import { beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

import { handleMembershipError } from "@/lib/membership";

describe("handleMembershipError: 403 self_signup_disabled", () => {
  beforeEach(() => toastError.mockClear());

  it("explica el registro cerrado con el contacto y ya no dice que todo se da de alta con el equipo", async () => {
    const res = new Response(JSON.stringify({ code: "self_signup_disabled" }), { status: 403 });
    expect(await handleMembershipError(res)).toBe(true);
    const text = String(toastError.mock.calls[0][0]);
    expect(text).toContain("El registro está cerrado por ahora");
    expect(text).toContain("team@cloudvalley.vc");
    expect(text).not.toMatch(/se dan de alta con el equipo/);
  });

  it("un 403 sin ese código sigue diciendo 'No autorizado'", async () => {
    await handleMembershipError(new Response("{}", { status: 403 }));
    expect(toastError).toHaveBeenCalledWith("No autorizado");
  });
});
