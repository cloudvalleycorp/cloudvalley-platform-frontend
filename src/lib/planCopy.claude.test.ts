import { describe, expect, it } from "vitest";
import { describeStartupPlan, PREMIUM_FEATURES, PREMIUM_OFFER } from "@/lib/planCopy";
import type { MyPlan } from "@/lib/plans";

const offer = [PREMIUM_OFFER.lead, PREMIUM_OFFER.listTitle, ...PREMIUM_OFFER.items, PREMIUM_OFFER.moreAi].join(" ");

describe("Tu plan sin planillas y con Claude en preparación (ADR-0090)", () => {
  it("el bloque Premium habla de Claude como algo en preparación y no de planillas", () => {
    expect(offer).toContain("Estamos preparando la conexión de Claude con los datos de tu startup.");
    expect(offer).toContain("Consultas tus métricas desde Claude.");
    expect(offer).not.toMatch(/planilla|xlsx|Sheets/i);
  });

  it("lo incluido en Premium dice que la conexión está en preparación", () => {
    expect(PREMIUM_FEATURES).toEqual(["Conexión con Claude (en preparación)"]);
  });

  it("el aviso de vencimiento no menciona planillas ni promete cortar una conexión que no existe", () => {
    const view = describeStartupPlan({ tier: "premium", payer: "startup", state: "expiring", valid_until: "2027-01-31", can_manage: true } as MyPlan);
    expect(view.notice).toContain("Si no se renueva, tu startup pasa a Basic y conservas todo lo cargado y tus reportes.");
    expect(view.notice).not.toMatch(/planilla|conexión/i);
  });
});
