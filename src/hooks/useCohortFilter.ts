import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useUrlState } from "@/hooks/useUrlState";
import { LIST_CONNECTIONS_URL, type Connection } from "@/lib/connections";
import { COHORT_NONE, matchesCohortFilter, useFundCohortsQuery, type ConnectionFundCohort, type FundCohort } from "@/lib/fundCohorts";
import { errorStatus, HttpError, retryUnlessClientError } from "@/lib/loadError";

// Filtro por "Cohorte del fondo". En el Portfolio y el Overview del investor la cohorte vive en `list-connections` (fund_cohort), no en el
// portfolio: se cruza por company_id con las conexiones activas del propio fondo. Si algo falla no se inventa nada: el filtro no se ofrece y
// no se aplica (la lista completa sigue visible) y se avisa el error con reintento. El valor vive en la URL (?cohorte=<id>|none).

export const COHORT_CONNECTIONS_KEY = ["portfolio-connection-cohorts"] as const;

/** Valor del filtro en la URL. Una cohorte que ya no existe vuelve a "Todas" con un aviso (regla 9 de deep links). */
export function useCohortParam(cohorts: FundCohort[], ready: boolean) {
  const [param, setParam] = useUrlState<string>("cohorte", "", { replace: true });
  const selected = param === "" ? undefined : param;
  useEffect(() => {
    if (!ready || !selected || selected === COHORT_NONE) return;
    if (!cohorts.some((c) => c.id === selected)) {
      toast.info("No encontramos ese batch. Mostramos todos los batches.");
      setParam("", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selected, cohorts]);
  return { selected, setSelected: (v: string | undefined) => setParam(v ?? "") };
}

/** Conexiones activas del propio fondo (list-connections no pagina: devuelve todas). Compartida por el filtro y el conteo por batch. */
export function useConnectedConnectionsQuery(enabled: boolean) {
  return useQuery({
    queryKey: COHORT_CONNECTIONS_KEY,
    enabled,
    staleTime: 30_000,
    retry: retryUnlessClientError,
    queryFn: async () => {
      const res = await fetch(`${LIST_CONNECTIONS_URL}?status=connected`, { credentials: "include" });
      if (!res.ok) throw new HttpError(res.status);
      const data = await res.json();
      return (Array.isArray(data?.connections) ? data.connections : []) as Connection[];
    },
  });
}

export function useCohortFilter<T extends { id: string }>(companies: T[], enabled: boolean) {
  const cohortsQ = useFundCohortsQuery(enabled);
  const connectionsQ = useConnectedConnectionsQuery(enabled);

  const cohorts: FundCohort[] = cohortsQ.data ?? [];
  const ready = enabled && cohortsQ.isSuccess && connectionsQ.isSuccess;
  const { selected, setSelected } = useCohortParam(cohorts, ready);

  const cohortByCompany = useMemo(() => {
    const m = new Map<string, ConnectionFundCohort | null>();
    for (const c of connectionsQ.data ?? []) if (c.counterpart_type === "company") m.set(c.counterpart_id, c.fund_cohort ?? null);
    return m;
  }, [connectionsQ.data]);

  const filtered = useMemo(
    () => (ready && selected ? companies.filter((c) => matchesCohortFilter(cohortByCompany.get(c.id), selected)) : companies),
    [companies, cohortByCompany, ready, selected],
  );

  const failed = enabled ? [cohortsQ, connectionsQ].find((q) => q.isError) : undefined;
  const loadError = failed
    ? {
        status: errorStatus(failed.error),
        retry: () => {
          if (cohortsQ.isError) void cohortsQ.refetch();
          if (connectionsQ.isError) void connectionsQ.refetch();
        },
      }
    : null;

  return { cohorts, cohortByCompany, selected, setSelected, filtered, available: ready && cohorts.length > 0, loadError };
}
