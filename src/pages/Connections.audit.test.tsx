import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Connections from "@/pages/Connections";
import { toast } from "sonner";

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

describe("Conexiones: auditoría de estados", () => {
  it("AUD-542: un 403 al listar destinos dice que falta permiso, no 'problema temporal'", async () => {
    asFundOwner();
    const base = globalThis.fetch as unknown as (u: unknown) => Promise<Response>;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => (String(u).includes("list-connection-targets") ? json({}, 403) : base(u)));
    const { dialog } = await openModal("Buscar en CloudValley");
    expect(await within(dialog).findByText(/no tiene permiso para ver la lista/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/problema temporal/)).toBeNull();
  });

  it("AUD-543 y AUD-545: el fondo ve 'Solicitud enviada a X' y un doble clic manda una sola solicitud", async () => {
    targets = [{ id: "s1", name: "Alfa" }];
    asFundOwner();
    const { dialog } = await openModal("Buscar en CloudValley");
    await within(dialog).findByText("Alfa");
    const inner = vi.mocked(globalThis.fetch).getMockImplementation()!;
    let requests = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, i) => {
      if (String(u).includes("request-connection")) {
        requests += 1;
        await new Promise((r) => setTimeout(r, 30));
        return json({});
      }
      return inner(u, i);
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Solicitar/ }));
    const send = await screen.findByRole("button", { name: "Enviar solicitud" });
    fireEvent.click(send);
    fireEvent.click(send);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Solicitud enviada a Alfa"));
    expect(requests).toBe(1);
  });
});
