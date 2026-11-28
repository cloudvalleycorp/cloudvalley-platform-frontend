import { describe, expect, it } from "vitest";
import {
  buildFundPlanPayload,
  buildGrantPayload,
  buildUpdatePayload,
  emptySourceForm,
  hasSourceChanges,
  parseCap,
  sourceToForm,
  validateFundPlanForm,
  validateSourceForm,
} from "@/lib/planForms";
import type { PlanSource } from "@/lib/plans";

const today = "2026-11-13";
const source: PlanSource = {
  source_id: "s1", plan: "premium", payer_type: "fund", payer_fund_id: "f1", valid_until: "2026-12-31",
  review_at: null, status: "active", reason: "x", created_by: null, created_at: null,
};

describe("validateSourceForm", () => {
  it("Premium sin pagador, sin vigencia y sin motivo no pasa", () => {
    const e = validateSourceForm({ ...emptySourceForm(), plan: "premium" }, null, today);
    expect(Object.keys(e).sort()).toEqual(["payer", "reason", "validUntil"]);
  });
  it("un fondo ya no puede ser pagador de una fuente nueva y un acceso liberado exige fecha de revisión", () => {
    const e = validateSourceForm({ ...emptySourceForm(), plan: "basic", payer: "fund" }, null, today);
    expect(e.payer).toMatch(/Un fondo ya no puede pagar/);
    const legacy = { source_id: "s1", plan: "basic", payer_type: "fund", payer_fund_id: "f1", valid_until: null, review_at: null, status: "active", reason: null, created_by: null, created_at: null } as const;
    expect(validateSourceForm({ ...emptySourceForm(), payer: "fund", validity: "none", reason: "motivo largo ok" }, legacy, today).payer).toBeUndefined();
    const g = validateSourceForm({ ...emptySourceForm(), payer: "granted" }, null, today);
    expect(g.reviewAt).toBeTruthy();
  });
  it("el motivo de 9 caracteres no vale; de 10 a 500 sí; de 501 no", () => {
    const f = { ...emptySourceForm(), reason: "123456789" };
    expect(validateSourceForm(f, null, today).reason).toBeTruthy();
    expect(validateSourceForm({ ...f, reason: "1234567890" }, null, today).reason).toBeUndefined();
    expect(validateSourceForm({ ...f, reason: "a".repeat(500) }, null, today).reason).toBeUndefined();
    expect(validateSourceForm({ ...f, reason: "a".repeat(501) }, null, today).reason).toBeTruthy();
  });
  it("la vigencia pasada se rechaza al conceder, pero una edición que no la toca no la revalida", () => {
    const f = { ...sourceToForm(source), validity: "date" as const, validUntil: "2026-01-01", reason: "motivo largo ok" };
    expect(validateSourceForm(f, null, today).validUntil).toBeTruthy();
    const old = { ...source, valid_until: "2026-01-01" };
    expect(validateSourceForm({ ...sourceToForm(old), reason: "motivo largo ok" }, old, today).validUntil).toBeUndefined();
  });
});

describe("payloads de fuentes", () => {
  it("conceder Basic sin vencimiento manda no_expiry y no manda valid_until", () => {
    const p = buildGrantPayload("c1", { ...emptySourceForm(), validity: "none", reason: " motivo largo ok " }, "req-1");
    expect(p).toEqual({ action: "grant_source", company_id: "c1", plan: "basic", payer_type: "none", reason: "motivo largo ok", request_id: "req-1", no_expiry: true });
  });
  it("actualizar solo manda lo que cambió", () => {
    const form = { ...sourceToForm(source), validUntil: "2027-01-31", reason: "motivo largo ok" };
    const p = buildUpdatePayload("c1", source, form);
    expect(p).toEqual({ action: "update_source", company_id: "c1", source_id: "s1", valid_until: "2027-01-31", reason: "motivo largo ok" });
    expect(hasSourceChanges(p)).toBe(true);
    expect(hasSourceChanges(buildUpdatePayload("c1", source, { ...sourceToForm(source), reason: "motivo largo ok" }))).toBe(false);
  });
  it("pasar de fondo a startup no manda payer_fund_id", () => {
    const p = buildUpdatePayload("c1", source, { ...sourceToForm(source), payer: "startup", fundId: "", reason: "motivo largo ok" });
    expect(p.payer_type).toBe("startup");
    expect(p).not.toHaveProperty("payer_fund_id");
  });
});

describe("plan del fondo: el tope vacío no es 0", () => {
  it("parseCap distingue vacío de 0 y de basura", () => {
    expect(parseCap("")).toBeNull();
    expect(parseCap("  ")).toBeNull();
    expect(parseCap("0")).toBe(0);
    expect(parseCap("12")).toBe(12);
    expect(Number.isNaN(parseCap("1.5"))).toBe(true);
    expect(Number.isNaN(parseCap("-1"))).toBe(true);
  });
  it("al crear el plan el tope es obligatorio; al editar puede quedar vacío (no se toca)", () => {
    const f = { cap: "", plan: "basic" as const, validUntil: "", reason: "motivo largo ok" };
    expect(validateFundPlanForm(f, { creating: true, originalUntil: null }, today).cap).toBeTruthy();
    expect(validateFundPlanForm(f, { creating: false, originalUntil: null }, today).cap).toBeUndefined();
    expect(validateFundPlanForm({ ...f, cap: "10001" }, { creating: false, originalUntil: null }, today).cap).toBeTruthy();
    expect(validateFundPlanForm({ ...f, cap: "0" }, { creating: true, originalUntil: null }, today).cap).toBeUndefined();
  });
  it("el payload no manda connection_cap si el campo está vacío, y manda 0 si el admin escribió 0", () => {
    const orig = { cap: 5, until: null };
    expect(buildFundPlanPayload("f1", { cap: "", validUntil: "", reason: "motivo largo ok" }, orig)).not.toHaveProperty("connection_cap");
    expect(buildFundPlanPayload("f1", { cap: "0", validUntil: "", reason: "motivo largo ok" }, orig)).toMatchObject({ connection_cap: 0 });
  });
  it("nunca manda contadores", () => {
    const p = buildFundPlanPayload("f1", { cap: "4", plan: "premium", seatQuota: "2", validUntil: "2027-01-01", reason: "motivo largo ok" }, null);
    expect(Object.keys(p).sort()).toEqual(["action", "connection_cap", "fund_id", "plan_valid_until", "reason", "seat_quota"]);
  });
  it("el seats disponibles vacío no se manda; 0 sí; fuera de 0 a 1000 no valida", () => {
    const orig = { cap: 5, until: null, seatQuota: 3 };
    expect(buildFundPlanPayload("f1", { cap: "", seatQuota: "", validUntil: "", reason: "motivo largo ok" }, orig)).not.toHaveProperty("seat_quota");
    expect(buildFundPlanPayload("f1", { cap: "", seatQuota: "0", validUntil: "", reason: "motivo largo ok" }, orig)).toMatchObject({ seat_quota: 0 });
    expect(buildFundPlanPayload("f1", { cap: "", seatQuota: "3", validUntil: "", reason: "motivo largo ok" }, orig)).not.toHaveProperty("seat_quota");
    const f = { cap: "1", validUntil: "", reason: "motivo largo ok" };
    expect(validateFundPlanForm({ ...f, seatQuota: "1001" }, { creating: false, originalUntil: null }, today).seatQuota).toBeTruthy();
    expect(validateFundPlanForm({ ...f, seatQuota: "-1" }, { creating: false, originalUntil: null }, today).seatQuota).toBeTruthy();
    expect(validateFundPlanForm({ ...f, seatQuota: "1000" }, { creating: false, originalUntil: null }, today).seatQuota).toBeUndefined();
  });
});
