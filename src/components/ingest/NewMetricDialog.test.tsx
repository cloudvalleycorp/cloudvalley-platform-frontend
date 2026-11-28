import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { NewMetricDialog } from "@/components/ingest/NewMetricDialog";
import { CreateMetricError, createInputMetric } from "@/lib/workbookMetrics";
import { backendMessage } from "@/lib/apiErrors";

afterEach(() => vi.restoreAllMocks());

const duplicateBody = {
  error: "duplicate_metric",
  message: "Ya existe una métrica que representa lo mismo: 'CAC'. Úsala, o confirma que quieres crear una nueva igual.",
  existing_metric_id: "cac",
  existing_name: "CAC",
  pending_confirmation: true,
};

describe("createInputMetric: métrica duplicada", () => {
  it("un 409 duplicate_metric muestra el mensaje del backend y nombra la existente, nunca el código", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(duplicateBody), { status: 409 }));
    const err = await createInputMetric("c1", { name: "Costo de adquisición", valueType: "money" }, []).catch((e) => e);
    expect(err).toBeInstanceOf(CreateMetricError);
    expect(err.message).toContain("Ya existe una métrica que representa lo mismo");
    expect(err.message).not.toBe("duplicate_metric");
    expect(err.duplicate).toEqual({ metricId: "cac", name: "CAC" });
  });

  it("crear igual reenvía con confirm_duplicate", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    await createInputMetric("c1", { name: "Costo de adquisición", valueType: "money", confirmDuplicate: true }, []);
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).confirm_duplicate).toBe(true);
  });

  it("un código sin frase no se muestra como mensaje", () => {
    expect(backendMessage({ error: "internal_error" }, "No pudimos. Prueba de nuevo.")).toBe("No pudimos. Prueba de nuevo.");
    expect(backendMessage({ error: "x", message: "Prueba en un minuto." }, "otro")).toBe("Prueba en un minuto.");
  });
});

describe("NewMetricDialog: ya existe una parecida", () => {
  const dup = () => Promise.reject(new CreateMetricError(409, duplicateBody.message, { metricId: "cac", name: "CAC" }));

  it("ofrece usar la existente o crear igual", async () => {
    const onUseExisting = vi.fn();
    const onOpenChange = vi.fn();
    render(<NewMetricDialog open defaultName="Costo de adquisición" onOpenChange={onOpenChange} onCreate={dup} canUseExisting={() => true} onUseExisting={onUseExisting} />);
    fireEvent.click(screen.getByRole("button", { name: "Crear métrica" }));
    await screen.findByText(/Ya tienes una métrica parecida: CAC/);
    fireEvent.click(screen.getByRole("button", { name: "Usar CAC" }));
    expect(onUseExisting).toHaveBeenCalledWith("cac");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("si la existente no recibe valores, no ofrece usarla pero sí crear igual", async () => {
    const onCreate = vi.fn().mockRejectedValueOnce(new CreateMetricError(409, duplicateBody.message, { metricId: "cac", name: "CAC" })).mockResolvedValueOnce(undefined);
    render(<NewMetricDialog open defaultName="Costo" onOpenChange={vi.fn()} onCreate={onCreate} canUseExisting={() => false} onUseExisting={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Crear métrica" }));
    await screen.findByText(/Ya tienes una métrica parecida/);
    expect(screen.queryByRole("button", { name: "Usar CAC" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Crear igual" }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(2));
    expect(onCreate.mock.calls[1][0]).toMatchObject({ confirmDuplicate: true });
  });
});
