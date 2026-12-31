import { describe, expect, it } from "vitest";
import { describeStartupPlan, PREMIUM_FEATURES, PREMIUM_OFFER } from "@/lib/planCopy";
import type { MyPlan } from "@/lib/plans";

const offer = [PREMIUM_OFFER.lead, PREMIUM_OFFER.listTitle, ...PREMIUM_OFFER.items, PREMIUM_OFFER.moreAi].join(" ");

describe("Tu plan sin planillas y con la conexión de una IA (ADR-0090, D224)", () => {
  it("el bloque Premium dice qué incluye la conexión con tu IA, sin decir que está en preparación y sin planillas", () => {
    expect(offer).toContain("Con Premium conectas tu IA, por ejemplo Claude, con los datos de tu startup.");
    expect(offer).toContain("Consultas tus métricas desde tu IA.");
    expect(offer).toContain("puedes deshacer una carga reciente desde tu IA");
    expect(offer).not.toMatch(/deshacer la carga/);
    expect(offer).not.toMatch(/preparando|preparación|puedes eliminarlos/i);
    expect(offer).not.toMatch(/planilla|xlsx|Sheets/i);
  });

  it("lo incluido en Premium dice qué permite la conexión con tu IA", () => {
    expect(PREMIUM_FEATURES).toEqual(["Conexión con tu IA (por ejemplo, Claude) para consultar y cargar tus métricas"]);
  });

  it("el aviso de vencimiento no menciona planillas ni promete cortar una conexión que no existe", () => {
    const view = describeStartupPlan({ tier: "premium", payer: "startup", state: "expiring", valid_until: "2027-01-31", can_manage: true } as MyPlan);
    expect(view.notice).toContain("Si no se renueva, tu startup pasa a Basic y conservas todo lo cargado y tus reportes.");
    expect(view.notice).not.toMatch(/planilla|conexión/i);
  });
});
