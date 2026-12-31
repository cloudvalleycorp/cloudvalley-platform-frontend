import { beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));
const redirect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/navigation", () => ({ redirectToLogin: redirect }));

import { handleMembershipError } from "@/lib/membership";

const FALLBACK = "No pudimos guardar el cambio. Revisa los datos y prueba de nuevo.";

describe("AUD-007: handleMembershipError no muestra texto crudo del servidor", () => {
  beforeEach(() => {
    toastError.mockClear();
    redirect.mockClear();
  });

  it("401 va a login y no muestra toast", async () => {
    expect(await handleMembershipError(new Response("{}", { status: 401 }))).toBe(true);
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("409 con una frase del servidor la muestra (sole_owner_cannot_leave)", async () => {
    const body = { error: "Eres el único dueño: traspasa la propiedad antes de salir.", code: "sole_owner_cannot_leave" };
    await handleMembershipError(new Response(JSON.stringify(body), { status: 409 }));
    expect(toastError).toHaveBeenCalledWith(body.error);
  });

  it("400 y 409 con un código como `error` nunca lo muestran tal cual", async () => {
    await handleMembershipError(new Response(JSON.stringify({ error: "duplicate_metric" }), { status: 400 }));
    await handleMembershipError(new Response(JSON.stringify({ error: "last_admin" }), { status: 409 }));
    expect(toastError.mock.calls[0][0]).toBe(FALLBACK);
    expect(toastError.mock.calls[1][0]).toBe(FALLBACK);
  });

  it("400 con cuerpo ilegible usa el mensaje propio", async () => {
    await handleMembershipError(new Response("<html>boom</html>", { status: 400 }));
    expect(toastError).toHaveBeenCalledWith(FALLBACK);
  });

  it("500 y 429 usan su frase y 200 no hace nada", async () => {
    await handleMembershipError(new Response("{}", { status: 500 }));
    await handleMembershipError(new Response("{}", { status: 429 }));
    expect(toastError.mock.calls[0][0]).toMatch(/No pudimos completar la acción/);
    expect(toastError.mock.calls[1][0]).toMatch(/demasiadas acciones/);
    expect(await handleMembershipError(new Response("{}", { status: 200 }))).toBe(false);
  });
});
