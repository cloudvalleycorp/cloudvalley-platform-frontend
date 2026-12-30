import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Reporting from "@/pages/Reporting";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: true, loading: false, user: { id: "u1" }, email: "a@b.c" }),
}));

const REPORT = { report_id: "r1", name: "Reporte de octubre", period: "2026-10", updated_at: "2026-10-30T10:00:00Z", published_version: 1, last_published_at: "2026-10-30T10:00:00Z" };

describe("Reporting: shares todavía cargando (AUD-541)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("no dice 'Sin compartir' hasta saber con quién se compartió", async () => {
    let releaseShares: (r: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes("list-financial-report-shares")) return new Promise<Response>((res) => (releaseShares = res));
        if (u.includes("list-financial-reports")) return new Response(JSON.stringify({ reports: [REPORT] }), { status: 200 });
        if (u.includes("list-records")) return new Response(JSON.stringify({ records: [{ period: "2026-10", revenue: 1 }] }), { status: 200 });
        return new Response("{}", { status: 200 });
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Reporting />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Reporte de octubre")).toBeInTheDocument();
    expect(screen.queryByText(/Sin compartir/)).not.toBeInTheDocument();
    releaseShares(new Response(JSON.stringify({ shares: [] }), { status: 200 }));
    await waitFor(() => expect(screen.getByText(/Sin compartir/)).toBeInTheDocument());
  });
});
