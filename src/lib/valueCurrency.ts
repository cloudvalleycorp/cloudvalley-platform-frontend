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
