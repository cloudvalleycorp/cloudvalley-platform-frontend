import { useQuery } from "@tanstack/react-query";
import { assertOk } from "@/lib/loadError";
import { LIST_METRIC_REQUIREMENT_COVERAGE_URL, type MetricRequirementCoverage } from "@/lib/metricRequirements";

async function fetchCoverage(): Promise<MetricRequirementCoverage[]> {
  const res = await fetch(LIST_METRIC_REQUIREMENT_COVERAGE_URL, { credentials: "include" });
  assertOk(res);
  const data = await res.json();
  return Array.isArray(data?.coverage) ? (data.coverage as MetricRequirementCoverage[]) : [];
}

export function useMetricRequirementCoverage() {
  // Si falla, `coverage` queda vacío pero `failed` avisa que es desconocido: no es "nadie cumple" ni "sin cobertura".
  const { data: coverage = [], isLoading: loading, isError: failed } = useQuery({
    queryKey: ["metric-requirement-coverage"],
    queryFn: fetchCoverage,
  });
  return { coverage, loading, failed };
}
