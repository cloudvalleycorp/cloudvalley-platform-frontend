import { useQuery } from "@tanstack/react-query";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { LIST_FINANCIAL_RECORDS_URL } from "@/lib/financialData";
import { fetchReports, fetchReportShares, reportsKey, reportSharesKey } from "@/hooks/useReportsList";
import { LIST_CONNECTIONS_URL } from "@/lib/connections";

const qs = (companyId: string) => `?company_id=${encodeURIComponent(companyId)}`;

async function getJson(url: string): Promise<Record<string, unknown>> {
  const res = await fetch(url, { credentials: "include" });
  assertOk(res); // un fallo no es "todavía no hizo nada"
  return (await res.json()) ?? {};
}

/** True si la startup tiene al menos un valor cargado (en todo el histórico: sin from/to). Un null nunca cuenta. */
async function fetchHasValue(companyId: string): Promise<boolean> {
  const data = await getJson(`${LIST_FINANCIAL_RECORDS_URL}${qs(companyId)}`);
  const records = Array.isArray(data.records) ? (data.records as Record<string, unknown>[]) : [];
  return records.some((row) => Object.entries(row).some(([key, v]) => key !== "period" && typeof v === "number"));
}

async function fetchFundConnected(): Promise<boolean> {
  const data = await getJson(LIST_CONNECTIONS_URL);
  return Array.isArray(data.connections) && (data.connections as { status?: string }[]).some((c) => c.status === "connected");
}

const opts = { retry: retryUnlessClientError } as const;

/**
 * Progreso de la guía de primer uso, calculado solo con datos del servidor.
 * Shares y conexiones los pide únicamente el dueño (el servidor responde 403 al resto) y solo si hace falta.
 */
export function useFirstUseProgress(companyId: string | null, isOwner: boolean, enabled: boolean) {
  const on = enabled && !!companyId;
  const values = useQuery({ queryKey: ["first-use", "values", companyId], queryFn: () => fetchHasValue(companyId!), enabled: on, ...opts });
  const reports = useQuery({ queryKey: reportsKey(companyId), queryFn: () => fetchReports(companyId!), select: (r) => r.length > 0, enabled: on, ...opts });
  const shares = useQuery({ queryKey: reportSharesKey(companyId), queryFn: () => fetchReportShares(companyId!), select: (r) => r.length > 0, enabled: on && isOwner, ...opts });
  const connections = useQuery({
    queryKey: ["first-use", "connections", companyId],
    queryFn: fetchFundConnected,
    enabled: on && isOwner && shares.data === false,
    ...opts,
  });

  const queries = [values, reports, ...(isOwner ? [shares, connections] : [])];
  const failed = queries.find((q) => q.isError);
  const loading = on && (values.isLoading || reports.isLoading || (isOwner && (shares.isLoading || (shares.data === false && connections.isLoading))));

  return {
    loading,
    isError: !!failed,
    errorStatus: failed ? errorStatus(failed.error) : null,
    retry: () => {
      for (const q of queries) if (q.isError) void q.refetch();
    },
    // El fallo de la lectura de valores es distinto al de la guía: sin ella el inicio no sabe si hay datos.
    valuesFailed: values.isError,
    valuesErrorStatus: values.isError ? errorStatus(values.error) : null,
    retryValues: () => void values.refetch(),
    hasValue: values.data === true,
    hasReport: reports.data === true,
    hasShare: shares.data === true,
    fundConnected: connections.data === true,
  };
}
