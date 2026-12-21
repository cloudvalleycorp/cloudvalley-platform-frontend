import { describe, expect, it } from "vitest";
import { pauseCause } from "./memoryLogic";

const ok = { interruptor: true, org_habilitada: true, derecho: true, solo_duenos: false };

describe("pauseCause: una sola causa, la primera que se cumple", () => {
  it("sin nada en contra: null", () => expect(pauseCause(ok, "user", true)).toBeNull());
  it("global", () => expect(pauseCause({ ...ok, interruptor: false }, "user", true)).toBe("global"));
  it("org", () => expect(pauseCause({ ...ok, org_habilitada: false }, "user", true)).toBe("org"));
  it("plan solo para startup", () => {
    expect(pauseCause({ ...ok, derecho: false }, "user", false)).toBe("plan");
    expect(pauseCause({ ...ok, derecho: false }, "investor", false)).toBeNull();
  });
  it("owners solo para miembros", () => {
    expect(pauseCause({ ...ok, solo_duenos: true }, "user", false)).toBe("owners");
    expect(pauseCause({ ...ok, solo_duenos: true }, "user", true)).toBeNull();
  });
  it("precedencia con varias causas a la vez", () => {
    const all = { interruptor: false, org_habilitada: false, derecho: false, solo_duenos: true };
    expect(pauseCause(all, "user", false)).toBe("global");
    expect(pauseCause({ ...all, interruptor: true }, "user", false)).toBe("org");
    expect(pauseCause({ ...all, interruptor: true, org_habilitada: true }, "user", false)).toBe("plan");
    expect(pauseCause({ ...all, interruptor: true, org_habilitada: true, derecho: true }, "user", false)).toBe("owners");
    expect(pauseCause({ ...all, interruptor: false, derecho: false }, "user", false)).toBe("global");
  });
  it("campos en null no afirman nada", () => {
    expect(pauseCause({ interruptor: null, org_habilitada: null, derecho: null, solo_duenos: null }, "user", false)).toBeNull();
  });
});
