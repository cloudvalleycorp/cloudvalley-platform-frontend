import { describe, expect, it } from "vitest";
import { fundCauseNotice } from "@/lib/fundPlan";
import { FUND_CAP_CAUSE, FUND_PLAN_EXPIRED_CAUSE, FUND_PLAN_MISSING_CAUSE } from "@/lib/connections";

describe("fundCauseNotice: un solo aviso por causa, con contacto único", () => {
  const base = { isOwner: true, hasConnections: false, until: null };
  it("plan vencido: fecha si la hay, 'siguen conectadas' solo con conexiones, contacto solo para el dueño", () => {
    expect(fundCauseNotice(FUND_PLAN_EXPIRED_CAUSE, { ...base, until: "31 de octubre de 2026" })).toBe(
      "El plan de tu fondo venció el 31 de octubre de 2026. No puedes conectar startups nuevas. Para renovarlo, escribe a team@cloudvalley.vc.",
    );
    expect(fundCauseNotice(FUND_PLAN_EXPIRED_CAUSE, { ...base, hasConnections: true })).toContain("siguen conectadas");
    expect(fundCauseNotice(FUND_PLAN_EXPIRED_CAUSE, base)).not.toContain("siguen conectadas");
    const member = fundCauseNotice(FUND_PLAN_EXPIRED_CAUSE, { ...base, isOwner: false });
    expect(member).not.toMatch(/escribe|team@/);
    expect(member).toContain("Pídele al dueño de tu fondo que lo gestione.");
  });
  it("plan faltante y cupo lleno usan el mismo correo y sin guiones largos", () => {
    expect(fundCauseNotice(FUND_PLAN_MISSING_CAUSE, base)).toBe("Tu fondo todavía no tiene un plan configurado. Escribe a team@cloudvalley.vc y lo configuramos.");
    expect(fundCauseNotice(FUND_CAP_CAUSE, base)).toContain("escribe a team@cloudvalley.vc");
    expect(fundCauseNotice(FUND_CAP_CAUSE, { ...base, isOwner: false })).not.toContain("team@");
    for (const c of [FUND_PLAN_EXPIRED_CAUSE, FUND_PLAN_MISSING_CAUSE, FUND_CAP_CAUSE]) expect(fundCauseNotice(c, base)).not.toMatch(/[—–]/);
  });
});
