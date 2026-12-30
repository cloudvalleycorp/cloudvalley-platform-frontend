import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSessionExpiredRedirect } from "./useSessionExpiredRedirect";

const redirect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/navigation", () => ({ redirectToLogin: redirect }));

afterEach(() => redirect.mockClear());

describe("useSessionExpiredRedirect (P1-1)", () => {
  it("con un 401 persistente llama a redirectToLogin una sola vez, sin navegar dentro de la app", () => {
    const { rerender } = renderHook(({ s }) => useSessionExpiredRedirect(s), { initialProps: { s: 401 as number | null } });
    rerender({ s: null });
    rerender({ s: 401 });
    rerender({ s: 401 });
    expect(redirect).toHaveBeenCalledTimes(1);
  });
  it("otros estados no redirigen", () => {
    renderHook(() => useSessionExpiredRedirect(403));
    renderHook(() => useSessionExpiredRedirect(null));
    expect(redirect).not.toHaveBeenCalled();
  });
});
