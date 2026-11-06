import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useReportsList } from "@/hooks/useReportsList";
import { useFirstUseProgress } from "@/hooks/useFirstUseProgress";

afterEach(() => vi.unstubAllGlobals());

describe("la lista de reportes se comparte con la guía de primer uso", () => {
  it("Reporting y el Dashboard piden list-financial-reports una sola vez", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("list-financial-reports")) return new Response(JSON.stringify({ reports: [{ report_id: "r1", name: "A" }] }), { status: 200 });
      return new Response(JSON.stringify({ records: [], shares: [], connections: [] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => ({ list: useReportsList("c1"), guide: useFirstUseProgress("c1", true, true) }), { wrapper });
    await waitFor(() => expect(result.current.list.reports).toHaveLength(1));
    await waitFor(() => expect(result.current.guide.hasReport).toBe(true));
    const reportCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes("list-financial-reports") && !String(u).includes("shares"));
    expect(reportCalls).toHaveLength(1);
  });
});
