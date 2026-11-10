import { describe, expect, it } from "vitest";
import { safeHttpUrl } from "@/lib/safeUrl";

describe("safeHttpUrl", () => {
  it("deja pasar solo http:// y https://", () => {
    expect(safeHttpUrl("https://acme.com")).toBe("https://acme.com");
    expect(safeHttpUrl("http://acme.com/x?y=1")).toBe("http://acme.com/x?y=1");
    expect(safeHttpUrl("  https://acme.com  ")).toBe("https://acme.com");
  });
  it("rechaza otros esquemas y lo que no es una URL", () => {
    for (const bad of ["javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "//evil.com", "acme.com", "ftp://x.com", "vbscript:x", "", "  ", "https://", "http:/x"]) {
      expect(safeHttpUrl(bad)).toBeNull();
    }
    expect(safeHttpUrl(null)).toBeNull();
    expect(safeHttpUrl(undefined)).toBeNull();
  });
});
