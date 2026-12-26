import { describe, expect, it } from "vitest";
import { pauseCause } from "./memoryLogic";

const ok = { switch: true, org_enabled: true, entitlement: true, owners_only: false };

describe("pauseCause: una sola causa, la primera que se cumple", () => {
  it("sin nada en contra: null", () => expect(pauseCause(ok, "user", true)).toBeNull());
  it("global", () => expect(pauseCause({ ...ok, switch: false }, "user", true)).toBe("global"));
  it("org", () => expect(pauseCause({ ...ok, org_enabled: false }, "user", true)).toBe("org"));
  it("plan solo para startup", () => {
    expect(pauseCause({ ...ok, entitlement: false }, "user", false)).toBe("plan");
    expect(pauseCause({ ...ok, entitlement: false }, "investor", false)).toBeNull();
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
  it("campos en null no afirman nada", () => {
    expect(pauseCause({ switch: null, org_enabled: null, entitlement: null, owners_only: null }, "user", false)).toBeNull();
  });
});
