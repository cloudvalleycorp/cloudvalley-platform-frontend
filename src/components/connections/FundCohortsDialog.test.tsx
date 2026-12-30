import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FundCohortsDialog } from "@/components/connections/FundCohortsDialog";
import { normalizeCohortName } from "@/lib/fundCohorts";

const state = vi.hoisted(() => ({ connections: { isSuccess: true, data: [] as unknown[] }, created: [] as string[] }));
vi.mock("@/hooks/useCohortFilter", () => ({ useConnectedConnectionsQuery: () => state.connections }));
vi.mock("@/lib/fundCohorts", async (orig) => ({
  ...(await orig<typeof import("@/lib/fundCohorts")>()),
  useFundCohortsQuery: () => ({ isLoading: false, isError: false, data: [{ id: "b1", name: "2026-Q1", archived: false }, { id: "b2", name: "Spring", archived: false }], refetch: vi.fn() }),
}));
const fetchMock = vi.fn();

const renderDialog = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FundCohortsDialog open onOpenChange={() => {}} isOwner />
    </QueryClientProvider>
  );

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "n", name: "Q6-2026", archived: false }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  state.connections = { isSuccess: true, data: [
    { counterpart_type: "company", fund_cohort: { id: "b1" } },
    { counterpart_type: "company", fund_cohort: { id: "b1" } },
    { counterpart_type: "company", fund_cohort: null },
  ] };
});

describe("batches del fondo (INV-42)", () => {
  it("normaliza espacios y el espacio antes de un guion pegado", () => {
    expect(normalizeCohortName("  Q6   -2026 ")).toBe("Q6-2026");
    expect(normalizeCohortName("Spring - 2026")).toBe("Spring - 2026");
  });

  it("envía el nombre normalizado", async () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Batch nuevo"), { target: { value: "Q6 -2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear batch" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ action: "create_cohort", name: "Q6-2026" });
  });

  it("muestra cuántas startups conectadas tiene cada batch, y 0 solo si de verdad es 0", () => {
    renderDialog();
    expect(screen.getByText("2 startups conectadas")).toBeInTheDocument();
    expect(screen.getByText("0 startups conectadas")).toBeInTheDocument();
    expect(screen.getByText(/Formato libre/)).toBeInTheDocument();
  });

  it("si las conexiones no cargaron dice Sin dato, nunca 0", () => {
    state.connections = { isSuccess: false, data: [] };
    renderDialog();
    expect(screen.getAllByText("Sin dato")).toHaveLength(2);
    expect(screen.queryByText(/0 startups conectadas/)).not.toBeInTheDocument();
  });
});

describe("eliminar un batch (AUD-548)", () => {
  it("si el servidor rechaza la eliminación, el diálogo de confirmación sigue abierto", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ code: "cohort_in_use" }), { status: 409 }));
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar el batch 2026-Q1" }));
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar batch" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeInTheDocument());
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Eliminar batch");
  });
});
