import { waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";

// Doble de `@/lib/turnstile` para las pruebas de pantallas con Turnstile. Uso en cada archivo de prueba:
//   vi.mock("@/lib/turnstile", async () => (await import("@/test/turnstileMock")).turnstileModule);
// Ninguna prueba toca Cloudflare: `render` solo registra las opciones y `ts.fail` simula que el script no carga.

export type TsOpts = { sitekey: string; action?: string; callback: (t: string) => void; "before-interactive-callback"?: () => void };
export const ts = { opts: [] as TsOpts[], fail: false };

export const turnstileModule = {
  TURNSTILE_ACTION_REGISTER: "register",
  TURNSTILE_ACTION_LOGIN: "login",
  TURNSTILE_ACTION_ACCEPT_INVITE: "accept_invite",
  resetTurnstileLoad: () => {},
  loadTurnstile: () =>
    ts.fail
      ? Promise.reject(new Error("turnstile_unavailable"))
      : Promise.resolve({
          render: (_c: HTMLElement, o: TsOpts) => (ts.opts.push(o), `w${ts.opts.length}`),
          reset: vi.fn(),
          remove: vi.fn(),
        }),
};

export const resetTs = () => {
  ts.opts = [];
  ts.fail = false;
};

/** Espera a que se hayan renderizado `n` widgets y devuelve el último. */
export async function lastWidget(n = 1): Promise<TsOpts> {
  await waitFor(() => expect(ts.opts.length).toBeGreaterThanOrEqual(n));
  return ts.opts[ts.opts.length - 1];
}
