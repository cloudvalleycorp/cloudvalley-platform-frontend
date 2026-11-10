import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSources } from "@/hooks/useSources";

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn(), message: vi.fn() } }));

afterEach(() => {
  vi.unstubAllGlobals();
  toastError.mockReset();
});

function setup(authUrl: unknown) {
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign, set href(v: string) { assign(v); } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("connect-sheets")) return new Response(JSON.stringify({ auth_url: authUrl }), { status: 200 });
      return new Response(JSON.stringify({}), { status: 200 });
    })
  );
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
  return { assign, ...renderHook(() => useSources("c1", true), { wrapper }) };
}

describe("useSources.connectGoogle (F-09)", () => {
  it("no navega a una auth_url que no es de accounts.google.com", async () => {
    const { assign, result } = setup("https://evil.example/phish");
    await act(async () => {
      await result.current.connectGoogle();
    });
    expect(assign).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalled();
  });

  it("navega a una auth_url de Google", async () => {
    const { assign, result } = setup("https://accounts.google.com/o/oauth2/v2/auth?x=1");
    await act(async () => {
      await result.current.connectGoogle();
    });
    expect(assign).toHaveBeenCalledWith("https://accounts.google.com/o/oauth2/v2/auth?x=1");
  });
});
