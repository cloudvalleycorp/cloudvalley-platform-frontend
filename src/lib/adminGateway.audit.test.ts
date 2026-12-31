import { afterEach, describe, expect, it, vi } from "vitest";
import { handleGatewayError } from "@/lib/adminGateway";

const toastError = vi.hoisted(() => vi.fn());
const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));
vi.mock("@/lib/navigation", () => ({ redirectToLogin: nav.redirectToLogin }));
afterEach(() => vi.clearAllMocks());

describe("AUD-429: handleGatewayError", () => {
  it("un 401 lleva a login y dice que la sesión venció", async () => {
    expect(await handleGatewayError(new Response("{}", { status: 401 }))).toBe(true);
    expect(nav.redirectToLogin).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining("Tu sesión venció"));
  });
  it("un 403 y un 500 dicen qué pasó y cómo seguir, sin 'Error 500' a secas", async () => {
    await handleGatewayError(new Response("{}", { status: 403 }));
    await handleGatewayError(new Response("{}", { status: 500 }));
    expect(toastError).toHaveBeenNthCalledWith(1, expect.stringContaining("no tiene permiso"));
    expect(toastError).toHaveBeenNthCalledWith(2, expect.stringContaining("No se aplicó ningún cambio"));
    expect(nav.redirectToLogin).not.toHaveBeenCalled();
  });
  it("una respuesta correcta no avisa", async () => {
    expect(await handleGatewayError(new Response("{}", { status: 200 }))).toBe(false);
  });
});

describe("handleGatewayError: 5xx que pudo quedar a medias", () => {
  it("dura lo suficiente para leer que hay que revisar la lista", async () => {
    await handleGatewayError(new Response("{}", { status: 500 }), { mayBePartial: true });
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining("Puede haber quedado a medias"), { duration: 12000 });
  });
});
