import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import Admin from "./Admin";

describe("Admin: actividad reciente con nombres largos (FND-38)", () => {
  it("el resumen se muestra completo como texto y puede pasar a otra línea", async () => {
    const summary = "Cloud VC Inversiones Asociadas conectó <i>Startup</i>";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({
        ok: true,
        status: 200,
        json: async () =>
          String(url).includes("list-global-activity")
            ? { events: [{ event_id: "e1", type: "x", occurred_at: "2026-10-20T12:00:00Z", org_id: "o1", org_name: "O", org_type: null, summary }] }
            : String(url).includes("list-platform-kpis")
              ? { counts: { active_companies: 1, active_funds: 1, active_users: 1 }, deltas: { active_companies: null, active_funds: null, active_users: null }, compared_to_date: null }
              : {},
      })),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><Admin /></MemoryRouter>
      </QueryClientProvider>,
    );
    const el = await screen.findByText(summary);
    expect(el).toHaveClass("break-words");
    expect(el).not.toHaveClass("truncate");
    expect(el.querySelector("i")).toBeNull();
  });
});
