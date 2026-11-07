import { beforeEach, describe, expect, it } from "vitest";
import { consumeNext, loginUrlWithNext, rememberNext, safeInternalPath } from "./navigation";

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
});
