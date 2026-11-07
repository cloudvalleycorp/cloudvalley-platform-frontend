import { beforeEach, describe, expect, it } from "vitest";
import { consumeNext, loginUrlWithNext, rememberNext, safeInternalPath, stripSensitiveParams } from "./navigation";

describe("navigation", () => {
  beforeEach(() => sessionStorage.clear());
  it("solo acepta rutas internas", () => {
    expect(safeInternalPath("/reporting?x=1")).toBe("/reporting?x=1");
    expect(safeInternalPath("//evil.com")).toBeNull();
    expect(safeInternalPath("https://evil.com")).toBeNull();
    expect(safeInternalPath("/a" + String.fromCharCode(92) + "b")).toBeNull();
    expect(safeInternalPath("/login?next=/x")).toBeNull();
    expect(safeInternalPath(null)).toBeNull();
  });
  it("loginUrlWithNext codifica el destino", () => {
    expect(loginUrlWithNext("/data-room?doc=1")).toBe("/login?next=%2Fdata-room%3Fdoc%3D1");
    expect(loginUrlWithNext("http://x")).toBe("/login");
  });
  it("recuerda y consume el destino una sola vez", () => {
    rememberNext("/metrics/abc");
    expect(consumeNext()).toBe("/metrics/abc");
    expect(consumeNext()).toBeNull();
    rememberNext("https://evil.com");
    expect(consumeNext()).toBeNull();
  });
  it("la analítica no recibe tokens de invitación", () => {
    expect(stripSensitiveParams("https://platform.cloudvalley.vc/onboarding?invite=abc&x=1")).toBe("https://platform.cloudvalley.vc/onboarding?x=1");
    expect(stripSensitiveParams("https://platform.cloudvalley.vc/onboarding?code=ZZ")).toBe("https://platform.cloudvalley.vc/onboarding");
    expect(stripSensitiveParams("https://platform.cloudvalley.vc/invitations?invitation_id=1")).toBe("https://platform.cloudvalley.vc/invitations");
    expect(stripSensitiveParams("/data-room?doc=1")).toBe("/data-room?doc=1");
  });
  it("loginUrlWithNext no lleva tokens de invitación pero sí el resto del destino", () => {
    expect(loginUrlWithNext("/onboarding?invite=secreto&x=1")).toBe("/login?next=" + encodeURIComponent("/onboarding?x=1"));
    expect(loginUrlWithNext("/invitations?invitation_id=7")).toBe("/login?next=" + encodeURIComponent("/invitations?invitation_id=7"));
  });
});
