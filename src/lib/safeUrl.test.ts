import { describe, expect, it, vi } from "vitest";
import { safeHttpUrl, openExternalUrl, safeGoogleAuthUrl, googleSheetUrl } from "@/lib/safeUrl";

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

describe("openExternalUrl", () => {
  it("abre solo URLs http(s), con noopener y noreferrer", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    expect(openExternalUrl("https://storage.googleapis.com/x?sig=1")).toBe(true);
    expect(open).toHaveBeenCalledWith("https://storage.googleapis.com/x?sig=1", "_blank", "noopener,noreferrer");
    open.mockClear();
    expect(openExternalUrl("javascript:alert(1)")).toBe(false);
    expect(openExternalUrl(null)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});

describe("safeGoogleAuthUrl", () => {
  it("acepta solo https://accounts.google.com/", () => {
    expect(safeGoogleAuthUrl("https://accounts.google.com/o/oauth2/v2/auth?x=1")).toBe("https://accounts.google.com/o/oauth2/v2/auth?x=1");
    for (const bad of ["http://accounts.google.com/", "https://accounts.google.com.evil.com/", "https://evil.com/?https://accounts.google.com/", "https://accounts.google.com@evil.com/", "javascript:alert(1)", "", null, undefined]) {
      expect(safeGoogleAuthUrl(bad as string)).toBeNull();
    }
  });
});

describe("googleSheetUrl (F-05)", () => {
  it("codifica el id de la planilla", () => {
    expect(googleSheetUrl("1AbC_d-9")).toBe("https://docs.google.com/spreadsheets/d/1AbC_d-9");
    expect(googleSheetUrl("x/../../evil?a=b#c")).toBe("https://docs.google.com/spreadsheets/d/x%2F..%2F..%2Fevil%3Fa%3Db%23c");
  });
});
