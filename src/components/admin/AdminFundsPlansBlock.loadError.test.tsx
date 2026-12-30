import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdminFundsPlansBlock } from "./AdminFundsPlansBlock";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.restoreAllMocks());

describe("AUD-171: revocar un seat sin la lista de nombres de startups", () => {
  it("con list-companies en 500 no ofrece opciones 'Startup sin nombre': avisa con Reintentar y al reintentar muestra los nombres", async () => {
    let companiesOk = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      const url = String(u);
      if (url.includes("list-companies")) return companiesOk ? json({ companies: [{ company_id: "c1", name: "Acme Test" }] }) : json({}, 500);
      if (url.includes("entity=seats")) return json({ seats: [{ company_id: "c1", status: "active", min_until: null }] });
      if (url.includes("entity=funds")) {
        return json({ funds: [{ fund_id: "f1", name: "Fondo Test", is_active: true, missing_plan: false, fund_plan: { connection_cap: 5, connected_count: 1, reserved_invites_count: 0, occupied: 1, available: 4, plan_valid_until: null } }] });
      }
      return json({});
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><AdminFundsPlansBlock /></MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Quitar cobertura Premium en Fondo Test/ }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/No pudimos cargar los nombres de las startups/)).toBeInTheDocument();
    expect(within(dialog).queryByText("Startup sin nombre")).toBeNull();
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    companiesOk = true;
    fireEvent.click(within(dialog).getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(within(dialog).getByRole("option", { name: "Acme Test" })).toBeInTheDocument());
  });
});
