// Reglas de dominio por métrica estándar: cuándo el número calculado no significa nada y se dice "No aplica".
// No cambian la fórmula, el valor guardado ni la API: solo lo que se muestra. Valen para toda startup.

export const NOT_APPLICABLE_LABEL = "No aplica";
// Para la tarjeta, en una línea: la explicación completa (NOT_APPLICABLE_HELP) está en el detalle de la métrica.
export const NOT_APPLICABLE_SHORT = "Sin crecimiento o sin gasto";
export const NOT_APPLICABLE_HELP = "No aplica cuando el MRR neto nuevo es cero o negativo, o cuando no hay gasto neto.";

// Clave: metric_id del catálogo o standard_key.
const RULES: Record<string, (value: number) => boolean> = {
  // Burn Multiple negativo (MRR neto nuevo negativo, o sin gasto neto) no mide eficiencia.
  burn_multiple: (value) => value < 0,
};

type MetricRef = { id?: string | null; standard_key?: string | null };

export function notApplicable(metric: MetricRef | null | undefined, value: number | null | undefined): boolean {
  if (!metric || value === null || value === undefined) return false;
  const rule = RULES[metric.id ?? ""] ?? RULES[metric.standard_key ?? ""];
  return !!rule && rule(value);
}

/** El valor, o null si no aplica (un gráfico corta la línea; nunca se pinta un 0). */
export function applicableValue(metric: MetricRef | null | undefined, value: number | null | undefined): number | null {
  if (value === null || value === undefined || notApplicable(metric, value)) return null;
  return value;
}
