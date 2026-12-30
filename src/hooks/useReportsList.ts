import { useQuery } from "@tanstack/react-query";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import {
  LIST_FINANCIAL_REPORTS_URL,
  LIST_FINANCIAL_REPORT_SHARES_URL,
  type ReportShare,
  type ReportSummary,
} from "@/lib/financialReports";

// Claves invalidables: AppLayout invalida todo tras una escritura del Asistente y estas listas se vuelven a pedir.
// La guía de primer uso (useFirstUseProgress) usa las mismas claves, así que no se pide lo mismo dos veces.
export const reportsKey = (companyId: string | null) => ["financial-reports", companyId] as const;
export const reportSharesKey = (companyId: string | null) => ["financial-report-shares", companyId] as const;

const qs = (companyId: string) => `?company_id=${encodeURIComponent(companyId)}`;

export async function fetchReports(companyId: string): Promise<ReportSummary[]> {
  const res = await fetch(`${LIST_FINANCIAL_REPORTS_URL}${qs(companyId)}`, { credentials: "include" });
  assertOk(res);
  const data = await res.json();
  return Array.isArray(data?.reports) ? data.reports : [];
}

export async function fetchReportShares(companyId: string): Promise<ReportShare[]> {
  const res = await fetch(`${LIST_FINANCIAL_REPORT_SHARES_URL}${qs(companyId)}`, { credentials: "include" });
  assertOk(res);
  const data = await res.json();
  return Array.isArray(data?.shares) ? data.shares : [];
}

export function useReportsList(companyId: string | null) {
  const q = useQuery({
    queryKey: reportsKey(companyId),
    queryFn: () => fetchReports(companyId!),
    enabled: !!companyId,
    retry: retryUnlessClientError,
  });
  return {
    reports: q.data ?? [],
    loading: !!companyId && q.isLoading,
    isError: q.isError,
    errorStatus: q.isError ? errorStatus(q.error) : null,
    reload: () => void q.refetch(),
  };
}

export function useReportShares(companyId: string | null, enabled: boolean) {
  const q = useQuery({
    queryKey: reportSharesKey(companyId),
    queryFn: () => fetchReportShares(companyId!),
    enabled: !!companyId && enabled,
    retry: retryUnlessClientError,
  });
  return { shares: q.data ?? [], loading: q.isLoading, isError: q.isError, reload: () => void q.refetch() };
}
