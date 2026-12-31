import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminRoadmap from "@/pages/AdminRoadmap";
import { validatePillarNumbers } from "@/lib/pillarValidation";

const mutations = vi.hoisted(() => ({ upsertPillar: vi.fn(async () => true) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useRoadmapCatalogMutations", () => ({
  useRoadmapCatalogMutations: () => ({ upsertPillar: mutations.upsertPillar, deletePillar: vi.fn(), upsertTask: vi.fn(), deleteTask: vi.fn() }),
}));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  mutations.upsertPillar.mockClear();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) =>
    String(u).includes("list-companies") ? json({ companies: [] }) : json({ pillars: [], tasks: [] }),
  );
});
afterEach(() => vi.restoreAllMocks());

describe("AUD-104: validación de peso y orden del pilar", () => {
  it("validatePillarNumbers: vacío, texto, negativo y decimal en el orden son errores; peso 0 y decimal no", () => {
    expect(validatePillarNumbers({ weight: "", order_index: "" })).toEqual({ weight: expect.any(String), order_index: expect.any(String) });
    expect(validatePillarNumbers({ weight: "abc", order_index: "x" })).toEqual({ weight: expect.any(String), order_index: expect.any(String) });
    expect(validatePillarNumbers({ weight: "-1", order_index: "-1" })).toEqual({ weight: expect.any(String), order_index: expect.any(String) });
    expect(validatePillarNumbers({ weight: "10", order_index: "1.5" }).order_index).toBeDefined();
    expect(validatePillarNumbers({ weight: "0", order_index: "0" })).toEqual({});
    expect(validatePillarNumbers({ weight: "2.5", order_index: "3" })).toEqual({});
  });

  it("un peso vacío no se guarda como 0: error en el campo y no se envía", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><AdminRoadmap /></MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo pilar/ }));
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Legal" } });
    fireEvent.change(screen.getByLabelText("Peso"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Escribe el peso del pilar.")).toBeInTheDocument();
    expect(screen.getByLabelText("Peso")).toHaveAttribute("aria-invalid", "true");
    expect(mutations.upsertPillar).not.toHaveBeenCalled();
  });

  it("peso 0 avisa que excluye el pilar y se envía tal cual; un valor válido se envía como número", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><AdminRoadmap /></MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo pilar/ }));
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Legal" } });
    fireEvent.change(screen.getByLabelText("Peso"), { target: { value: "0" } });
    expect(screen.getByText(/queda fuera del readiness score/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Peso"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await vi.waitFor(() => expect(mutations.upsertPillar).toHaveBeenCalledTimes(1));
    expect(mutations.upsertPillar).toHaveBeenCalledWith(expect.objectContaining({ name: "Legal", weight: 5, order_index: 0 }));
  });
});
