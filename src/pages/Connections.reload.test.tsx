import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Connections from "@/pages/Connections";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
let listCalls = 0;

beforeEach(() => {
  listCalls = 0;
  auth.v = { user: { id: "u" }, loading: false, role: "investor", isAdmin: false, fund_id: "f1", company_id: null, is_owner: true, email: "a@b.c" };
  vi.spyOn(globalThis, "fetch").mockImplementation((u) => {
    const url = String(u);
    if (url.includes("list-connections")) {
      listCalls += 1;
      // La recarga queda en curso: es justo cuando antes se desmontaba la lista.
      if (listCalls > 1) return new Promise<Response>(() => {});
      return Promise.resolve(json({ connections: [{ connection_id: "c1_f1", status: "connected", direction: "received", counterpart_id: "c1", counterpart_name: "Acme", counterpart_type: "company", created_at: "2026-11-01T10:00:00Z" }] }));
    }
    if (url.includes("entity=cohorts")) return Promise.resolve(json({ cohorts: [] }));
    if (url.includes("manage-fund-invitations")) return Promise.resolve(json({ invitations: [], next_cursor: null, summary: {}, quota: {} }));
    if (url.includes("manage-fund-seats")) return Promise.resolve(json({ quota: { total: 0, used: 0, free: 0 }, min_months: 3, startups: [], next_cursor: null }));
    if (url.includes("list-financial-report-shares")) return Promise.resolve(json({ shares: [] }));
    return Promise.resolve(json({}));
  });
});
afterEach(() => vi.restoreAllMocks());

describe("Conexiones: recarga al cerrar Administrar batches", () => {
  it("conserva la lista y el foco vuelve al botón que abrió el diálogo", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/conexiones"]}><Connections /></MemoryRouter>
      </QueryClientProvider>,
    );
    const btn = await screen.findByRole("button", { name: "Administrar batches" });
    btn.focus();
    fireEvent.click(btn);
    await screen.findByRole("dialog");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Carga inicial, el conteo por batch que pide el diálogo al abrirse y la recarga al cerrar.
    expect(listCalls).toBe(3);
    expect(btn.isConnected).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(btn));
  });
});
