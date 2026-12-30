import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useFirstUseProgress } from "@/hooks/useFirstUseProgress";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useFirstUseProgress: fallo de valores", () => {
  it("distingue el fallo de la lectura de valores del de reportes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("list-records") ? new Response("{}", { status: 403 }) : new Response(JSON.stringify({ reports: [] }), { status: 200 }),
      ),
    );
    const { result } = renderHook(() => useFirstUseProgress("c1", false, true), { wrapper });
    await waitFor(() => expect(result.current.valuesFailed).toBe(true));
    expect(result.current.valuesErrorStatus).toBe(403);
    expect(result.current.hasValue).toBe(false);
  });
});
