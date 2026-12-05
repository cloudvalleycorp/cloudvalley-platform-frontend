// Monedas ISO 4217 que se ofrecen al elegir una moneda base o la moneda de un valor.
// Ningún código ni nombre se escribe a mano: la lista sale de Intl (ICU del navegador), los nombres de
// Intl.DisplayNames y la sugerencia por región o huso de dos librerías (country-to-currency y
// countries-and-timezones). El servidor valida contra la misma fuente (ICU) y sigue siendo la autoridad:
// un código que acá aparezca y allá no, vuelve como 400 y se muestra el error.
import countryToCurrency from "country-to-currency";
import { getTimezone } from "countries-and-timezones";

// Códigos que ISO 4217 define pero que no son una moneda en la que una empresa registra montos. Es la misma
// política que aplica el backend (shared/currencies.py::NON_CURRENCY_CODES): sin moneda y pruebas, metales,
// unidades de cuenta y de bonos, y fondos.
export const NON_CURRENCY_CODES: ReadonlySet<string> = new Set([
  "XXX", "XTS",
  "XAU", "XAG", "XPT", "XPD",
  "XDR", "XSU", "XUA", "XBA", "XBB", "XBC", "XBD", "XAD",
  "BOV", "CHE", "CHW", "CLF", "COU", "MXV", "USN", "USS", "UYI", "UYW",
]);

const CODE_RE = /^[A-Z]{3}$/;

function offered(codes: Iterable<string>): string[] {
  const out = new Set<string>();
  for (const c of codes) if (typeof c === "string" && CODE_RE.test(c) && !NON_CURRENCY_CODES.has(c)) out.add(c);
  return Array.from(out).sort();
}

let cached: string[] | null = null;

/** Todas las monedas que se ofrecen, ordenadas por código. Sin Intl.supportedValuesOf (navegadores viejos),
 *  el respaldo es el conjunto de monedas por país de country-to-currency: una sola fuente, sin lista a mano. */
export function allCurrencies(): string[] {
  if (cached) return cached;
  let list: string[] = [];
  try {
    list = offered((Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("currency") ?? []);
  } catch {
    list = [];
  }
  if (list.length === 0) list = offered(Object.values(countryToCurrency));
  cached = list;
  return list;
}

/** Solo para tests: olvida la lista calculada. */
export function resetCurrencyCache(): void {
  cached = null;
  names = undefined;
}

let names: Intl.DisplayNames | null | undefined;
function displayNames(): Intl.DisplayNames | null {
  if (names !== undefined) return names;
  try {
    names = new Intl.DisplayNames(["es-AR"], { type: "currency", fallback: "none" });
  } catch {
    names = null;
  }
  return names;
}

/** Nombre en español, sin código: "Dólar estadounidense". null si el navegador no lo conoce. */
export function currencyName(code: string): string | null {
  try {
    const name = displayNames()?.of(code);
    if (!name || name === code) return null;
    // ICU escribe rangos con raya ("Leones (1964—2022)"); el texto visible no lleva rayas ni guiones largos.
    const clean = name.replace(/\s*[\u2014\u2013]\s*/g, "-");
    return clean.charAt(0).toLocaleUpperCase("es-AR") + clean.slice(1);
  } catch {
    return null;
  }
}

/** "Dólar estadounidense (USD)", o solo el código si no hay nombre. */
export function currencyLabel(code: string): string {
  const name = currencyName(code);
  return name ? `${name} (${code})` : code;
}

function currencyOfCountry(country: string | null | undefined): string | null {
  if (!country) return null;
  const code = (countryToCurrency as Record<string, string | undefined>)[country.toUpperCase()];
  return code && allCurrencies().includes(code) ? code : null;
}

/** Moneda del huso solo si todos sus países usan la misma moneda; si no, null. */
export function currencyForTimezone(timezone: string | null | undefined): string | null {
  if (!timezone) return null;
  let countries: string[] = [];
  try {
    countries = getTimezone(timezone)?.countries ?? [];
  } catch {
    countries = [];
  }
  const found = new Set(countries.map(currencyOfCountry));
  if (found.size !== 1) return null;
  return [...found][0];
}

/** Moneda de la región explícita del idioma del navegador ("es-AR" -> ARS). Un idioma sin región ("es") no se adivina. */
export function currencyForLocale(locale: string | null | undefined): string | null {
  if (!locale) return null;
  try {
    return currencyOfCountry(new Intl.Locale(locale).region);
  } catch {
    return null;
  }
}

function browserLocale(): string | null {
  return typeof navigator !== "undefined" && navigator.language ? navigator.language : null;
}

/** Moneda sugerida solo si es inequívoca. Manda el huso (dice dónde opera la startup); la región del idioma del
 *  navegador solo se usa si no hay huso, porque "en-US" en un equipo de Buenos Aires indica idioma, no país.
 *  Un huso que no define una sola moneda no cae a la región: no se sugiere nada. Sin datos: null (nunca USD por defecto). */
export function suggestCurrency(opts: { timezone?: string | null; locale?: string | null } = {}): string | null {
  if (opts.timezone) return currencyForTimezone(opts.timezone);
  return currencyForLocale(opts.locale !== undefined ? opts.locale : browserLocale());
}
