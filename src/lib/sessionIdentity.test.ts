import { afterEach, describe, expect, it } from "vitest";
import {
  ASSISTANT_DRAFT_KEY,
  IDENTITY_CHANGE_MARK_KEY,
  clearPersonStorage,
  computeIdentity,
  identityChanged,
  shouldSkipIdentityNavigation,
} from "@/lib/sessionIdentity";
import { NEXT_KEY } from "@/lib/navigation";
import { MEMBERSHIP_INTENT_KEY } from "@/lib/membership";

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

const base = { user_id: "u1", role: "user", company_id: "c1", fund_id: null, is_owner: true };

describe("sessionIdentity", () => {
  it("un campo ausente cuenta como null", () => {
    expect(computeIdentity({ user_id: "u1" })).toEqual({ user_id: "u1", role: null, company_id: null, fund_id: null, is_owner: null });
  });

  it("misma huella: no cambió; cualquier campo distinto: cambió", () => {
    const mine = computeIdentity(base);
    expect(identityChanged(mine, { ...base })).toBe(false);
    for (const patch of [{ user_id: "u2" }, { role: "admin" }, { company_id: "c2" }, { fund_id: "f1" }, { is_owner: false }]) {
      expect(identityChanged(mine, { ...base, ...patch })).toBe(true);
    }
  });

  it("vista parcial: solo compara los campos que trae", () => {
    const mine = computeIdentity(base);
    expect(identityChanged(mine, { user_id: "u1", role: "user" }, true)).toBe(false);
    expect(identityChanged(mine, { user_id: "u2", role: "user" }, true)).toBe(true);
  });

  it("clearPersonStorage borra borrador y destino pendiente pero no la marca anti-bucle", () => {
    sessionStorage.setItem(ASSISTANT_DRAFT_KEY, "x");
    sessionStorage.setItem(NEXT_KEY, "/roadmap");
    sessionStorage.setItem(IDENTITY_CHANGE_MARK_KEY, "1");
    clearPersonStorage();
    expect(sessionStorage.getItem(ASSISTANT_DRAFT_KEY)).toBeNull();
    expect(sessionStorage.getItem(NEXT_KEY)).toBeNull();
    expect(sessionStorage.getItem(IDENTITY_CHANGE_MARK_KEY)).toBe("1");
  });

  it("anti-bucle: la primera navegación deja marca, la segunda dentro de 10 s se omite", () => {
    expect(shouldSkipIdentityNavigation(1_000_000)).toBe(false);
    expect(shouldSkipIdentityNavigation(1_005_000)).toBe(true);
    expect(shouldSkipIdentityNavigation(1_011_000)).toBe(false);
  });

  it("R4: clearPersonStorage borra la intención de unión de localStorage", () => {
    localStorage.setItem(MEMBERSHIP_INTENT_KEY, JSON.stringify({ code: "ABC" }));
    clearPersonStorage();
    expect(localStorage.getItem(MEMBERSHIP_INTENT_KEY)).toBeNull();
  });
});
