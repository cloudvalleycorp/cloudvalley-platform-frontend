import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Connections from "@/pages/Connections";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ is_owner: true }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", isAdmin: false, company_id: null, fund_id: "f1", email: "a@b.test", is_owner: auth.is_owner }),
}));
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

beforeEach(() => {
  auth.is_owner = true;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("list-connections"))
      return json({
        connections: [
          {
            connection_id: "c1_f1", status: "connected", direction: "sent", counterpart_id: "c1", counterpart_name: "Acme", counterpart_type: "company",
            message: null, requested_by_name: "Ana", created_at: "2026-09-01T10:00:00Z", responded_at: null, batch: null, year: null,
            counterpart_logo_url: null, counterpart_vertical: null, counterpart_website_url: "https://acme.test", counterpart_linkedin_url: null, fund_cohort: null,
          },
        ],
      });
    if (url.includes("get-plan")) return json({ fund_plan: { state: "active", connection_cap: 5, connected_count: 1, available: 4, invitations_enabled: true } });
    if (url.includes("manage-fund-invitations")) return json({ invitations: [], cohorts: [], next_cursor: null, summary: {}, quota: {} });
    if (url.includes("cohort")) return json({ cohorts: [] });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Connections />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("INV-25: conexiones del fondo en tabla", () => {
  it("columnas compactas, sin Estado; sin fecha dice 'Sin dato' y el enlace del sitio se conserva", async () => {
    renderIt();
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Startup", "Desde", "Batch", "Acciones"]);
    expect(within(table).getByText("Sin dato")).toBeInTheDocument();
    expect(within(table).queryByText("Conectado")).not.toBeInTheDocument();
    expect(within(table).getByRole("link", { name: "Sitio web de Acme" })).toBeInTheDocument();
    expect(within(table).queryByRole("combobox")).not.toBeInTheDocument(); // sin batches creados se lee "Sin asignar", no un select de una opción
  });

  it("el dueño elimina desde 'Más acciones', con la consecuencia en la confirmación", async () => {
    renderIt();
    expect(screen.queryByRole("button", { name: "Eliminar conexión" })).not.toBeInTheDocument();
    fireEvent.keyDown(await screen.findByRole("button", { name: "Más acciones de Acme" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Eliminar conexión" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Se deja de compartir lo que te había compartido y no vuelve al reconectar. Si le asignaste cobertura Premium, se cierra.");
  });

  it("el miembro no tiene 'Más acciones' y lee el batch sin editarlo", async () => {
    auth.is_owner = false;
    renderIt();
    const table = await screen.findByRole("table");
    expect(within(table).getByRole("link", { name: "Ver la ficha de Acme" })).toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: /Más acciones/ })).not.toBeInTheDocument();
    expect(within(table).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(table).getByTestId("cohort-c1")).toHaveTextContent("Sin asignar");
  });
});

describe("INV-25: nombre sin partirse", () => {
  it("el nombre queda en una línea: min-w-0, tope absoluto y texto truncado con title (no se monta sobre la columna siguiente)", async () => {
    renderIt();
    const link = (await screen.findAllByRole("link", { name: "Acme" }))[0];
    expect(link.className).toContain("min-w-0");
    expect(link.className).toContain("max-w-surface-sm");
    expect(link.className).not.toContain("max-w-full");
    const text = within(link).getByText("Acme");
    expect(text.className).toContain("truncate");
    expect(text).toHaveAttribute("title", "Acme");
  });
});
