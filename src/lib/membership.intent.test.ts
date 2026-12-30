import { describe, expect, it } from "vitest";
import { MEMBERSHIP_INTENT_KEY, forgetPendingMembership } from "@/lib/membership";

describe("AUD-285: el código de unión guardado no sobrevive al cierre de sesión", () => {
  it("forgetPendingMembership (que ejecuta signOut) borra la intención de unirse", () => {
    localStorage.setItem(MEMBERSHIP_INTENT_KEY, JSON.stringify({ role: "user", email: "a@ejemplo.test", savedAt: Date.now(), intent: { kind: "join", code: "ABC123" } }));
    forgetPendingMembership();
    expect(localStorage.getItem(MEMBERSHIP_INTENT_KEY)).toBeNull();
  });
});
