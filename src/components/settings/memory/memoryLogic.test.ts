import { describe, expect, it } from "vitest";
import { clientKey, groupClients, pauseCause, stripTestExample, type ClientView } from "./memoryLogic";

const ok = { switch: true, org_enabled: true, entitlement: true, owners_only: false };

describe("pauseCause: una sola causa, la primera que se cumple", () => {
  it("sin nada en contra: null", () => expect(pauseCause(ok, "user", true)).toBeNull());
  it("global", () => expect(pauseCause({ ...ok, switch: false }, "user", true)).toBe("global"));
  it("org", () => expect(pauseCause({ ...ok, org_enabled: false }, "user", true)).toBe("org"));
  it("plan solo para startup", () => {
    expect(pauseCause({ ...ok, entitlement: false }, "user", false)).toBe("plan");
    expect(pauseCause({ ...ok, entitlement: false }, "investor", false)).toBeNull();
  });
  it("plan desconocido (lectura fallida) en startup: plan_unknown; el fondo nunca evalúa plan", () => {
    expect(pauseCause({ ...ok, entitlement: null }, "user", true)).toBe("plan_unknown");
    expect(pauseCause({ ...ok, entitlement: null }, "investor", true)).toBeNull();
    expect(pauseCause({ ...ok, entitlement: undefined as unknown as null }, "user", true)).toBe("plan_unknown");
  });
  it("owners solo para miembros", () => {
    expect(pauseCause({ ...ok, owners_only: true }, "user", false)).toBe("owners");
    expect(pauseCause({ ...ok, owners_only: true }, "user", true)).toBeNull();
  });
  it("precedencia con varias causas a la vez", () => {
    const all = { switch: false, org_enabled: false, entitlement: false, owners_only: true };
    expect(pauseCause(all, "user", false)).toBe("global");
    expect(pauseCause({ ...all, switch: true }, "user", false)).toBe("org");
    expect(pauseCause({ ...all, switch: true, org_enabled: true }, "user", false)).toBe("plan");
    expect(pauseCause({ ...all, switch: true, org_enabled: true, entitlement: true }, "user", false)).toBe("owners");
    expect(pauseCause({ ...all, switch: false, entitlement: false }, "user", false)).toBe("global");
  });
  it("campos en null no afirman nada (el plan en null de una startup es plan_unknown, no una pausa)", () => {
    expect(pauseCause({ switch: null, org_enabled: null, entitlement: null, owners_only: null }, "user", false)).toBe("plan_unknown");
    expect(pauseCause({ switch: null, org_enabled: null, entitlement: null, owners_only: null }, "investor", false)).toBeNull();
  });
});

describe("groupClients", () => {
  const a: ClientView = { name: "Claude", url: "https://claude.ai/a", steps: ["Paso A"] };
  const b: ClientView = { name: " claude ", url: "https://claude.ai/b?x=1", steps: ["Paso B"] };
  it("dos clientes con el mismo nombre dan un grupo; gana la dirección con parámetros y el otro queda plegado, en cualquier orden", () => {
    for (const input of [[a, b], [b, a]]) {
      const g = groupClients(input);
      expect(g).toHaveLength(1);
      expect(g[0].url).toBe("https://claude.ai/b?x=1");
      expect(g[0].steps).toEqual(["Paso B"]);
      expect(g[0].otherWays).toEqual([["Paso A"]]);
    }
  });
  it("sin ningún open_url: pasos sin botón", () => {
    const g = groupClients([{ name: "Claude", url: null, steps: ["Uno"] }, { name: "claude", url: null, steps: ["Dos"] }]);
    expect(g).toHaveLength(1);
    expect(g[0].url).toBeNull();
    expect(g[0].steps).toEqual(["Uno"]);
    expect(g[0].otherWays).toEqual([["Dos"]]);
  });
  it("un cliente y pasos idénticos que no se repiten", () => {
    expect(groupClients([a])).toEqual([{ name: "Claude", url: a.url, steps: ["Paso A"], otherWays: [] }]);
    expect(groupClients([a, { ...a, url: null }])[0].otherWays).toEqual([]);
  });
  it("la clave ignora espacios repetidos y formas Unicode equivalentes; las otras formas iguales entre sí se muestran una vez", () => {
    const g = groupClients([
      { name: "Claude  AI", url: "https://claude.ai/a", steps: ["A"] },
      { name: "claude ai", url: null, steps: ["Z"] },
      { name: "ＣＬＡＵＤＥ AI", url: null, steps: ["Z"] },
    ]);
    expect(g).toHaveLength(1);
    expect(g[0].otherWays).toEqual([["Z"]]);
  });
  it("nombres distintos son grupos distintos", () => {
    expect(groupClients([a, { name: "Otro", url: null, steps: ["X"] }]).map((g) => g.name)).toEqual(["Claude", "Otro"]);
  });
});

describe("stripTestExample", () => {
  it("quita la frase de prueba del servidor y deja el resto", () => {
    expect(stripTestExample("Inicia sesion en CloudValley y toca Permitir. Para probar, preguntale: Como van mis metricas este mes?")).toBe("Inicia sesion en CloudValley y toca Permitir.");
    expect(stripTestExample("Pulsa Conectar.")).toBe("Pulsa Conectar.");
  });
});

describe("clientKey", () => {
  it("NFKC: ancho completo, espacios repetidos y mayúsculas dan la misma clave", () => {
    expect(clientKey("ＣＬＡＵＤＥ")).toBe("claude");
    expect(clientKey("  Claude   AI ")).toBe("claude ai");
    expect(clientKey("ＣＬＡＵＤＥ")).toBe(clientKey("claude"));
  });
});
