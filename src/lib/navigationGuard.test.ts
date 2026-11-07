import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Guardia de navegación (M32, regla "rutas relativas"): la navegación interna no escribe dominios ni puertos a mano.
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const files = walk(join(process.cwd(), "src"));

describe("navigationGuard", () => {
  it("ninguna navegación asigna una dirección http escrita a mano", () => {
    const bad: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      if (/window\.location\.(href\s*=|assign\()\s*["'`]https?:/.test(text)) bad.push(f);
      if (/navigate\(\s*["'`]https?:/.test(text)) bad.push(f);
    }
    expect(bad).toEqual([]);
  });

  it("ningún href interno apunta a nuestro dominio con http", () => {
    const bad: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      if (/href=["'`]https?:\/\/[^"'`]*(cloudvalley\.vc|vercel\.app|localhost)/.test(text)) bad.push(f);
    }
    expect(bad).toEqual([]);
  });

  it("los enlaces <a href> externos que abren otra pestaña usan rel noopener", () => {
    const bad: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(/<a\b[^>]*href=["'{][^>]*https?:[^>]*>/g)) {
        if (/target=["']_blank/.test(m[0]) && !/rel=["'][^"']*noopener/.test(m[0])) bad.push(`${f}: ${m[0].slice(0, 80)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("no hay <a href> interno que recargue la página completa (usar Link)", () => {
    const bad: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(/<a\b[^>]*href=["']\/[a-z][^"']*["']/g)) bad.push(`${f}: ${m[0].slice(0, 80)}`);
    }
    expect(bad).toEqual([]);
  });
});
