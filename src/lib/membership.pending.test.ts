import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetPendingMembership, getPendingMembership, rememberPendingMembership } from "@/lib/membership";

describe("membresía pendiente (F-02)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.useRealTimers();
  });

  it("se guarda en sessionStorage, no en localStorage", () => {
    rememberPendingMembership("ABC123");
    expect(getPendingMembership()?.code).toBe("ABC123");
    expect(localStorage.getItem("cv:pending_membership")).toBeNull();
    expect(sessionStorage.getItem("cv:pending_membership")).not.toBeNull();
  });

  it("vence a la hora y se borra", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-13T10:00:00Z"));
    rememberPendingMembership("ABC123");
    vi.setSystemTime(new Date("2026-11-13T10:59:00Z"));
    expect(getPendingMembership()?.code).toBe("ABC123");
    vi.setSystemTime(new Date("2026-11-13T11:01:00Z"));
    expect(getPendingMembership()).toBeNull();
    expect(sessionStorage.getItem("cv:pending_membership")).toBeNull();
  });

  it("un valor viejo en localStorage se limpia y no se usa", () => {
    localStorage.setItem("cv:pending_membership", JSON.stringify({ code: "OLD", requestedAt: Date.now() }));
    expect(getPendingMembership()).toBeNull();
    expect(localStorage.getItem("cv:pending_membership")).toBeNull();
  });

  it("forgetPendingMembership borra ambos", () => {
    rememberPendingMembership("ABC123");
    forgetPendingMembership();
    expect(getPendingMembership()).toBeNull();
  });
});
