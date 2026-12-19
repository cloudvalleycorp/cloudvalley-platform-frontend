import { useEffect, useMemo, useState } from "react";
import { extractRawFieldQueries, resolveRawFieldQueries, type RawFieldFailure } from "@/lib/formulaEngine";

/**
 * Resuelve, una sola vez por período (deduplicado entre fórmulas), todas
 * las llamadas FIELDSUM/FIELDCOUNT/FIELDCOUNTD/FIELDAVG referenciadas por un
 * conjunto de fórmulas — para pasarle el resultado a evalFormula/
 * evalFormulaDetailed sin que cada componente (AnnualGrid, CalculatedMetricsGrid,
 * MetricInfoSheet, FormulaField...) dispare sus propias llamadas de red
 * repetidas para la misma fórmula+período.
 *
 * `periods` puede tener varios elementos (ej. los 12 meses de un año para
 * AnnualGrid/MetricInfoSheet) — se resuelven todos en un solo request
 * batcheado (query-raw-fields), con la unión deduplicada de queries que
 * necesiten las `formulas` pasadas.
 */
export function useRawFieldValues(
  companyId: string | null,
  periods: string[],
  formulas: (string | null | undefined)[],
  // Quien muestra "Reintentar" lo sube para volver a pedir los mismos períodos y fórmulas.
  reloadKey = 0
): {
  valuesByPeriod: Record<string, Record<string, number | null>>;
  loading: boolean;
  // Si el servidor no devolvió los valores, los null de valuesByPeriod son "no se pudo calcular", no "sin dato".
  // null = sin fallo. "forbidden" = 403. Quien imprime un valor (el PDF) lo usa para no decir "Sin dato".
  failure: RawFieldFailure | null;
} {
  const [valuesByPeriod, setValuesByPeriod] = useState<Record<string, Record<string, number | null>>>({});
  // Clave del último pedido ya resuelto: mientras no coincida con la actual hay un pedido pendiente, y `loading` es true
  // desde el mismo render en que cambian los períodos (no un render después), así nadie lee "sin dato" de un mes que viene en camino.
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [failure, setFailure] = useState<RawFieldFailure | null>(null);

  // Claves estables para el efecto: no queremos re-disparar solo porque los
  // arrays son referencias nuevas en cada render — solo si el contenido
  // realmente cambió.
  const periodsKey = periods.join(",");
  const formulasKey = formulas.filter(Boolean).join("\n---\n");
  const hasQueries = useMemo(
    () => formulasKey.split("\n---\n").filter(Boolean).some((f) => extractRawFieldQueries(f).length > 0),
    [formulasKey]
  );
  const requestKey = `${companyId}|${periodsKey}|${formulasKey}|${reloadKey}`;
  const pending = !!companyId && periodsKey !== "" && hasQueries && settledKey !== requestKey;

  useEffect(() => {
    const periodList = periodsKey ? periodsKey.split(",") : [];
    const queries = formulasKey
      .split("\n---\n")
      .filter(Boolean)
      .flatMap((f) => extractRawFieldQueries(f));
    if (!companyId || periodList.length === 0 || queries.length === 0) {
      setValuesByPeriod({});
      setFailure(null);
      return;
    }
    let cancelled = false;
    let failed: RawFieldFailure | null = null;
    resolveRawFieldQueries(queries, companyId, periodList, (kind) => {
      failed = kind;
    })
      .then((byPeriod) => {
        if (cancelled) return;
        setValuesByPeriod(byPeriod);
        setFailure(failed);
      })
      .finally(() => {
        if (!cancelled) setSettledKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, periodsKey, formulasKey, reloadKey]);

  // Un fallo anterior no se arrastra mientras hay un pedido nuevo en camino (un reintento).
  return { valuesByPeriod, loading: pending, failure: pending ? null : failure };
}
