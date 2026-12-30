import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AccessManagementTab } from "@/components/dataRoom/AccessManagementTab";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const share = (over: Record<string, unknown>) => ({
  connection_id: "k1", counterpart_name: "Fondo Norte", expires_at: null, shared_at: "2026-12-01T00:00:00Z", shared_by_name: null, is_expired: false,
  resource_type: "document", document_id: "d1", document_name: "Balance", folder_id: null, folder_name: null, ...over,
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function openRevoke(shares: unknown[], unshareImpl: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => (String(u).includes("unshare") ? unshareImpl() : json({ shares }))));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AccessManagementTab companyId="c1" documentIdsUnderFolder={() => []} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /Fondo Norte/ }));
  fireEvent.click(await screen.findByRole("button", { name: /Revocar acceso a/ }));
  return screen.findByRole("alertdialog");
}

describe("AUD-418: revocar con la red caída", () => {
  it("si fetch lanza, el botón se libera y hay un solo aviso", async () => {
    const dialog = await openRevoke([share({})], async () => {
      throw new TypeError("network");
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Revocar acceso" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Revocar acceso" })).not.toHaveAttribute("aria-disabled", "true"));
  });
});

describe("AUD-419: el aviso dice qué pierde el fondo", () => {
  it("de un documento avisa de las otras vías", async () => {
    const dialog = await openRevoke([share({})], async () => json({}));
    expect(dialog).toHaveTextContent("lo seguirá viendo por esa vía");
  });
  it("de una carpeta avisa que pierde todo lo que contiene", async () => {
    const dialog = await openRevoke([share({ resource_type: "folder", document_id: null, document_name: null, folder_id: "f1", folder_name: "Legal" })], async () => json({}));
    expect(dialog).toHaveTextContent("pierde todo lo que contiene");
  });
});
