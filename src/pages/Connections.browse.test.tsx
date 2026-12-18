import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Connections from "@/pages/Connections";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let fundPlan: Record<string, unknown>;
let targets: { id: string; name: string }[];
let connections: Record<string, unknown>[];

const fp = (over: Record<string, unknown> = {}) => ({
  plan: "basic", plan_valid_until: null, state: "active", connection_cap: 5, connected_count: 3, reserved_invites_count: 1,
  occupied: 4, available: 1, can_manage: true, invitations_enabled: true, pending_invitations_count: 0, ...over,
});
const conn = (over: Record<string, unknown>) => ({
  connection_id: "x", status: "connected", direction: "received", counterpart_id: "x", counterpart_name: "X", counterpart_type: "company",
  message: null, requested_by_name: "Ana", created_at: "2026-11-01T10:00:00Z", responded_at: "2026-11-02T10:00:00Z", batch: null, year: null, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  fundPlan = { fund_plan: fp() };
  targets = [];
  connections = [conn({ connection_id: "c0", counterpart_id: "c0", counterpart_name: "Otra" })];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("get-plan")) return json(fundPlan);
    if (url.includes("list-connection-targets")) return json({ targets });
    if (url.includes("manage-fund-invitations") && url.includes("entity=links")) return json({ links: [], next_cursor: null });
    if (url.includes("manage-fund-invitations") && url.includes("entity=cohorts")) return json({ cohorts: [] });
    if (url.includes("manage-fund-invitations")) return json({ invitations: [], next_cursor: null, summary: {}, quota: {} });
    if (url.includes("manage-fund-seats")) return json({ quota: { total: 0, used: 0, free: 0 }, min_months: 3, startups: [], next_cursor: null });
    if (url.includes("list-connections")) return json({ connections });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const asFundOwner = () => (auth.v = { user: { id: "u" }, loading: false, role: "investor", isAdmin: false, fund_id: "f1", company_id: null, is_owner: true, email: "a@b.c" });
const asStartupOwner = () => (auth.v = { user: { id: "u" }, loading: false, role: "user", isAdmin: false, fund_id: null, company_id: "c1", is_owner: true, email: "a@b.c" });
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);
async function openModal(buttonName: string) {
  const user = { type: async (el: HTMLElement, v: string) => { fireEvent.change(el, { target: { value: v } }); }, clear: async (el: HTMLElement) => { fireEvent.change(el, { target: { value: "" } }); }, click: async (el: HTMLElement) => { fireEvent.click(el); } };
  render(<MemoryRouter><Connections /></MemoryRouter>, { wrapper });
  const btn = await screen.findByRole("button", { name: buttonName });
  await waitFor(() => expect(btn).toBeEnabled());
  fireEvent.click(btn);
  return { user, dialog: await screen.findByRole("dialog") };
}

describe("Conexiones: buscar en el modal (INV-14, FND-30)", () => {
  it("la búsqueda ignora tildes y mayúsculas en los dos sentidos", async () => {
    targets = [{ id: "s1", name: "Ágil Labs" }, { id: "s2", name: "Calidad" }, { id: "s3", name: "Zeta" }];
    asFundOwner();
    const { user, dialog } = await openModal("Buscar en CloudValley");
    expect(await within(dialog).findByText("Ágil Labs")).toBeInTheDocument();
    await user.type(within(dialog).getByRole("searchbox"), "agil");
    expect(within(dialog).getByText("Ágil Labs")).toBeInTheDocument();
    expect(within(dialog).queryByText("Zeta")).toBeNull();
    await user.clear(within(dialog).getByRole("searchbox"));
    await user.type(within(dialog).getByRole("searchbox"), "CALIDAD");
    expect(within(dialog).getByText("Calidad")).toBeInTheDocument();
  });

  it("buscar con tilde encuentra un nombre sin tilde", async () => {
    targets = [{ id: "s1", name: "Agil Labs" }];
    asFundOwner();
    const { user, dialog } = await openModal("Buscar en CloudValley");
    await within(dialog).findByText("Agil Labs");
    await user.type(within(dialog).getByRole("searchbox"), "Ágil");
    expect(within(dialog).getByText("Agil Labs")).toBeInTheDocument();
  });

  it("fondo: título 'Buscar en CloudValley' con el campo 'Buscar startup'", async () => {
    asFundOwner();
    const { dialog } = await openModal("Buscar en CloudValley");
    expect(within(dialog).getByRole("heading", { name: "Buscar en CloudValley" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Buscar startup")).toBeInTheDocument();
  });

  it("startup: título 'Solicitar conexión' con el campo 'Buscar fondo'", async () => {
    asStartupOwner();
    const { dialog } = await openModal("Solicitar conexión");
    expect(within(dialog).getByRole("heading", { name: "Solicitar conexión" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Buscar fondo")).toBeInTheDocument();
  });

  it("fondo dueño: el vacío con búsqueda ofrece Invitar startups, cierra el modal y abre el flujo sin rellenar nada", async () => {
    asFundOwner();
    const { user, dialog } = await openModal("Buscar en CloudValley");
    await user.type(within(dialog).getByRole("searchbox"), "Nada");
    expect(
      await within(dialog).findByText(/No encontramos «Nada» en CloudValley\. Si la startup ya usa CloudValley, búscala por otro nombre\. Si todavía no está, invítala por correo\./),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Invitar startups" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Buscar en CloudValley" })).toBeNull());
    const invite = await screen.findByRole("dialog");
    for (const input of within(invite).queryAllByRole("textbox")) expect(input).not.toHaveValue("Nada");
  });

  it("fondo dueño sin poder invitar: texto y causa, sin botón de invitar", async () => {
    fundPlan = { fund_plan: fp({ invitations_enabled: false }) };
    asFundOwner();
    const { user, dialog } = await openModal("Buscar en CloudValley");
    await user.type(within(dialog).getByRole("searchbox"), "Nada");
    expect(await within(dialog).findByText(/No encontramos «Nada» en CloudValley/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Esta función aún no está activa para tu fondo/)).toBeInTheDocument();
    // Sin contradicción: no se ofrece invitar y el correo de contacto es un enlace.
    expect(within(dialog).getByText(/Si todavía no está, no puedes invitarla por ahora\./)).toBeInTheDocument();
    expect(within(dialog).queryByText(/invítala por correo/)).toBeNull();
    expect(within(dialog).getByRole("link", { name: "team@cloudvalley.vc" })).toHaveAttribute("href", "mailto:team@cloudvalley.vc");
    expect(within(dialog).queryByRole("button", { name: "Invitar startups" })).toBeNull();
  });

  it("startup: el vacío con búsqueda no ofrece invitar y enlaza al correo de contacto", async () => {
    asStartupOwner();
    const { user, dialog } = await openModal("Solicitar conexión");
    await user.type(within(dialog).getByRole("searchbox"), "Inexistente");
    expect(await within(dialog).findByText(/No encontramos un fondo llamado «Inexistente»\. Prueba con otro nombre o pídele al fondo/)).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "team@cloudvalley.vc" })).toHaveAttribute("href", "mailto:team@cloudvalley.vc");
    expect(within(dialog).queryByRole("button", { name: /Invitar/ })).toBeNull();
  });

  it("sin búsqueda el vacío conserva el texto de siempre", async () => {
    asFundOwner();
    const { dialog } = await openModal("Buscar en CloudValley");
    expect(await within(dialog).findByText("Todavía no hay startups disponibles para solicitar conexión.")).toBeInTheDocument();
  });

  it("la lista va disponibles, Pendiente y Conectado", async () => {
    targets = [{ id: "a", name: "Alfa" }, { id: "b", name: "Beta" }, { id: "c", name: "Gamma" }];
    connections = [
      conn({ connection_id: "k1", counterpart_id: "a", counterpart_name: "Alfa", status: "connected" }),
      conn({ connection_id: "k2", counterpart_id: "b", counterpart_name: "Beta", status: "pending", direction: "sent" }),
    ];
    asFundOwner();
    const { dialog } = await openModal("Buscar en CloudValley");
    await within(dialog).findByText("Gamma");
    const names = ["Gamma", "Beta", "Alfa"].map((n) => within(dialog).getByText(n));
    expect(names[0].compareDocumentPosition(names[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(names[1].compareDocumentPosition(names[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
