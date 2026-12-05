import { afterEach, describe, expect, it, vi } from "vitest";
import countryToCurrency from "country-to-currency";
import {
  NON_CURRENCY_CODES,
  allCurrencies,
  currencyForLocale,
  currencyForTimezone,
  currencyLabel,
  currencyName,
  resetCurrencyCache,
  suggestCurrency,
} from "@/lib/currencies";

type IntlWithValues = typeof Intl & { supportedValuesOf?: (k: string) => string[] };

afterEach(() => {
  vi.restoreAllMocks();
  resetCurrencyCache();
});

describe("allCurrencies", () => {
  it("sale de Intl.supportedValuesOf y excluye fondos, metales, unidades de cuenta y códigos de prueba", () => {
    const fake = ["USD", "JPY", "XAU", "XXX", "XTS", "CLF", "XDR", "KWD", "ARS", "usd", "TOOLONG"];
    vi.spyOn(Intl as IntlWithValues, "supportedValuesOf").mockReturnValue(fake);
    expect(allCurrencies()).toEqual(["ARS", "JPY", "KWD", "USD"]);
  });

  it("con el Intl real ofrece más que la lista vieja de 13 y nunca un código excluido", () => {
    const all = allCurrencies();
    expect(all.length).toBeGreaterThan(100);
    for (const c of ["USD", "ARS", "EUR", "BRL", "JPY", "KWD", "CHF"]) expect(all).toContain(c);
    for (const c of NON_CURRENCY_CODES) expect(all).not.toContain(c);
  });

  it("sin Intl.supportedValuesOf usa las monedas por país de la librería, sin lista a mano", () => {
    const intl = Intl as IntlWithValues;
    const original = intl.supportedValuesOf;
    // Navegador viejo: la función no existe.
    Object.defineProperty(intl, "supportedValuesOf", { value: undefined, configurable: true, writable: true });
    try {
      const all = allCurrencies();
      expect(all).toContain("ARS");
      expect(all).toContain("USD");
      expect(new Set(all)).toEqual(new Set(Object.values(countryToCurrency).filter((c) => !NON_CURRENCY_CODES.has(c))));
    } finally {
      Object.defineProperty(intl, "supportedValuesOf", { value: original, configurable: true, writable: true });
    }
  });

  it("si Intl.supportedValuesOf lanza, también cae al respaldo", () => {
    vi.spyOn(Intl as IntlWithValues, "supportedValuesOf").mockImplementation(() => {
      throw new RangeError("x");
    });
    expect(allCurrencies()).toContain("EUR");
  });
});

describe("currencyLabel", () => {
  it("nombre en español con mayúscula inicial y el código", () => {
    expect(currencyLabel("USD")).toBe("Dólar estadounidense (USD)");
    expect(currencyLabel("ARS")).toBe("Peso argentino (ARS)");
    expect(currencyLabel("JPY")).toMatch(/^Yen.*\(JPY\)$/);
  });

  it("sin nombre conocido o sin Intl.DisplayNames muestra solo el código", () => {
    expect(currencyName("ZZZ")).toBeNull();
    expect(currencyLabel("ZZZ")).toBe("ZZZ");
    resetCurrencyCache();
    vi.spyOn(Intl, "DisplayNames").mockImplementation(() => {
      throw new Error("sin soporte");
    });
    expect(currencyLabel("USD")).toBe("USD");
  });
});

describe("suggestCurrency", () => {
  it("por huso, solo si todos sus países usan la misma moneda", () => {
    expect(currencyForTimezone("America/Argentina/Buenos_Aires")).toBe("ARS");
    expect(currencyForTimezone("America/Sao_Paulo")).toBe("BRL");
    expect(currencyForTimezone("Europe/Paris")).toBe("EUR"); // Francia y Mónaco: los dos en euros
    expect(currencyForTimezone("Europe/Berlin")).toBeNull(); // compartido con países de otras monedas
    expect(currencyForTimezone("America/Panama")).toBeNull();
    expect(currencyForTimezone("UTC")).toBeNull();
    expect(currencyForTimezone("Marte/Olympus_Mons")).toBeNull();
    expect(currencyForTimezone(null)).toBeNull();
  });

  it("por región explícita del idioma; un idioma sin región no se adivina", () => {
    expect(currencyForLocale("es-AR")).toBe("ARS");
    expect(currencyForLocale("pt-BR")).toBe("BRL");
    expect(currencyForLocale("es")).toBeNull();
    expect(currencyForLocale("no es un locale")).toBeNull();
    expect(currencyForLocale(null)).toBeNull();
  });

  it("manda el huso; la región solo si no hay huso; nunca USD por defecto", () => {
    expect(suggestCurrency({ timezone: "America/Argentina/Cordoba", locale: "en-US" })).toBe("ARS");
    expect(suggestCurrency({ timezone: "UTC", locale: "en-US" })).toBeNull(); // huso sin moneda: no cae a la región
    expect(suggestCurrency({ timezone: null, locale: "es-UY" })).toBe("UYU");
    expect(suggestCurrency({ timezone: null, locale: "es" })).toBeNull();
    vi.spyOn(navigator, "language", "get").mockReturnValue("es-CL");
    expect(suggestCurrency()).toBe("CLP");
  });
  it("B8-06: un nombre de ICU con raya ('Leones (1964—2022)') se muestra sin raya", () => {
    resetCurrencyCache();
    vi.spyOn(Intl.DisplayNames.prototype, "of").mockReturnValue("leones (1964—2022)");
    expect(currencyName("SLL")).toBe("Leones (1964-2022)");
    expect(currencyLabel("SLL")).not.toMatch(/[\u2014\u2013]/);
  });
});
