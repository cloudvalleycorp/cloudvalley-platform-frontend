import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { MyOrganization } from "./MyOrganization";

// S-D1: el PATCH de perfil manda la versión que se cargó (expected_updated_at) y un 409 profile_changed no pisa ni finge éxito.
const auth = vi.hoisted(() => ({ v: { role: "user", company_id: "c1", refreshSession: vi.fn() } as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useImageUpload", () => ({ useImageUpload: () => ({ upload: vi.fn(), uploading: false }) }));
vi.mock("@/hooks/useStartup", () => ({
  useStartup: () => ({ startup: { logo_url: null, vertical: "Fintech", linkedin_url: null, website_url: null, stage: "seed", business_model: "SaaS" }, refetch: vi.fn() }),
}));

const VERSION = "2026-11-10T12:00:00.123456+00:00";
const org = { type: "company", id: "c1", name: "Maritos", join_code: "ABC123", is_owner: true, industry: "", website: "", target_raise_usd: null, cohort_number: null, cohort_year: null, description: "Texto actual", updated_at: VERSION };
const okJson = (body: unknown) => ({ ok: true, status: 200, json: async () => body, clone() { return this; } });
const conflict = () => {
  const body = { error: "El perfil cambió desde que lo cargaste. Se recomienda recargarlo antes de guardar.", code: "profile_changed" };
  const res = { ok: false, status: 409, json: async () => body, clone: () => res };
  return res;
};

const fetchMock = vi.fn();
const patches = () => fetchMock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "PATCH");
const gets = () => fetchMock.mock.calls.filter((c) => !(c[1] as RequestInit | undefined)?.method);

beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => (init?.method === "PATCH" ? conflict() : okJson(org)));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const editAndSave = async () => {
  render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
  await screen.findByText("Maritos");
  fireEvent.click(screen.getAllByRole("button", { name: /Editar detalles/ })[0]);
  fireEvent.change(screen.getByLabelText("Descripción"), { target: { value: "Mi borrador sin guardar" } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
  await waitFor(() => expect(patches()).toHaveLength(1));
};

describe("Mi startup: el guardado de detalles no pisa cambios ajenos (S-D1)", () => {
  it("el PATCH manda expected_updated_at con la versión cargada", async () => {
    await editAndSave();
    expect(JSON.parse(String((patches()[0][1] as RequestInit).body))).toMatchObject({ expected_updated_at: VERSION });
  });

  it("ante 409 profile_changed conserva el borrador, no anuncia éxito y ofrece recargar", async () => {
    await editAndSave();
    expect(await screen.findByRole("button", { name: "Recargar los datos actuales" })).toBeInTheDocument();
    expect((screen.getByLabelText("Descripción") as HTMLTextAreaElement).value).toBe("Mi borrador sin guardar");
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.queryByText("Detalles actualizados")).not.toBeInTheDocument();
    // No recarga sola (eso borraría el borrador): sigue habiendo una sola lectura.
    expect(gets()).toHaveLength(1);
  });

  it("Recargar los datos actuales vuelve a leer el perfil y cierra la edición", async () => {
    await editAndSave();
    fireEvent.click(await screen.findByRole("button", { name: "Recargar los datos actuales" }));
    await waitFor(() => expect(gets()).toHaveLength(2));
    await waitFor(() => expect(screen.queryByLabelText("Descripción")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Recargar los datos actuales" })).not.toBeInTheDocument();
  });

  it("un 409 de otro tipo muestra el error del servidor, no 'Error inesperado'", async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "PATCH") return okJson(org);
      const res = { ok: false, status: 409, json: async () => ({ error: "Otro conflicto" }), clone: () => res };
      return res;
    });
    await editAndSave();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Otro conflicto"));
    expect(screen.queryByRole("button", { name: "Recargar los datos actuales" })).not.toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
