// Moneda de cada valor cargado, por período y clave de dato (la devuelve list-records en `record_meta`).
// Un valor de dinero cargado sin moneda se dice "(sin moneda)": no se le inventa un "$" ni un USD.
import type { MetricDef } from "@/lib/metrics";

export type ValueCurrencies = Record<string, Record<string, string | null>>;

export function currenciesFromRecordMeta(meta: unknown): ValueCurrencies {
  const out: ValueCurrencies = {};
  if (!meta || typeof meta !== "object") return out;
  for (const [period, byKey] of Object.entries(meta as Record<string, unknown>)) {
    if (!byKey || typeof byKey !== "object") continue;
    for (const [key, m] of Object.entries(byKey as Record<string, unknown>)) {
      const c = (m as { currency?: unknown } | null)?.currency;
      (out[period] ??= {})[key] = typeof c === "string" && c ? c : null;
    }
  }
  return out;
}

const isMoneyDef = (def: MetricDef) => def.value_type === "money" || (!!def.unit && /^[A-Z]{3}$/.test(def.unit));

/** true solo si se sabe que el valor de dinero de ese período se cargó sin moneda. Sin información, no afirma nada. */
export function isWithoutCurrency(def: MetricDef, currencies: ValueCurrencies, period: string): boolean {
  if (def.metric_type !== "input" || !def.input_key || !isMoneyDef(def)) return false;
  const byKey = currencies[period];
  return !!byKey && def.input_key in byKey && byKey[def.input_key] === null;
}

/**
 * Moneda de un valor de dinero en un período: el código con que se cargó, null si se cargó sin moneda, o la declarada
 * en la definición (`currency`) si no hay información del valor. undefined = no se sabe: no se afirma ninguna. La
 * unidad "USD" de las métricas de plantilla no cuenta como moneda (B8-02). Una métrica que no es un monto no tiene moneda.
 */
export function valueCurrencyOf(def: MetricDef, currencies: ValueCurrencies, period: string): string | null | undefined {
  if (!isMoneyDef(def)) return undefined;
  if (def.metric_type === "input" && def.input_key) {
    const byKey = currencies[period];
    if (byKey && def.input_key in byKey) return byKey[def.input_key];
  }
  return def.currency ?? undefined;
}
