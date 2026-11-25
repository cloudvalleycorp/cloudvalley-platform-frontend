import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const cfg = JSON.parse(readFileSync("vercel.json", "utf8")) as {
  rewrites: unknown[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const all = cfg.headers.find((h) => h.source === "/(.*)")?.headers ?? [];
const get = (k: string) => all.find((h) => h.key === k)?.value;

describe("vercel.json: headers de seguridad (F-10)", () => {
  it("aplica a todas las rutas con los headers conservadores", () => {
    expect(get("X-Content-Type-Options")).toBe("nosniff");
    expect(get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(get("X-Frame-Options")).toBe("DENY");
  });
  it("la CSP es Report-Only (no enforcing) y no rompe Google OAuth ni signed URLs", () => {
    expect(get("Content-Security-Policy")).toBeUndefined();
    const csp = get("Content-Security-Policy-Report-Only") ?? "";
    expect(csp).toContain("connect-src 'self' https://api.cloudvalley.vc https://storage.googleapis.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("'unsafe-eval'");
  });
  it("Cloudflare Turnstile (/r) solo en script-src, frame-src y connect-src, sin abrir otras directivas", () => {
    const csp = get("Content-Security-Policy-Report-Only") ?? "";
    const CF = "https://challenges.cloudflare.com";
    const dirs = csp.split(";").map((d) => d.trim());
    for (const name of ["script-src", "frame-src", "connect-src"]) expect(dirs.find((d) => d.startsWith(name + " "))).toContain(CF);
    const others = dirs.filter((d) => !/^(script-src|frame-src|connect-src) /.test(d));
    expect(others.join(";")).not.toContain("cloudflare");
  });
  it("conserva el rewrite de la SPA", () => {
    expect(cfg.rewrites).toHaveLength(1);
  });
});
