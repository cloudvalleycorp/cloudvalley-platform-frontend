import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MetricPropertyPanel } from "@/components/metrics/MetricPropertyPanel";
import type { MetricDef } from "@/lib/metrics";

vi.mock("@/contexts/AssistantContext", () => ({ useOpenAssistant: () => () => {} }));

const metric = {
  id: "m1",
  name: "Revenue",
  category: "Finanzas",
  metric_type: "calculated",
  input_key: null,
  value_type: "money",
  unit: "USD",
  source: null,
  source_connection_id: null,
  formula_expression: null,
  query: null,
  description: "Ingresos",
} as unknown as MetricDef;

const renderPanel = (isOwner = true) =>
  render(
    <MemoryRouter>
    <MetricPropertyPanel
      metric={metric}
      creating={false}
      open
      isOwner={isOwner}
      companyId="c1"
      allMetrics={[metric]}
      categories={[{ id: "Finanzas", label: "Finanzas" }]}
      inputKeySuggestions={[]}
      defaultCategory="Finanzas"
      privacy={{}}
      onTogglePrivacy={vi.fn()}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      onDeleted={vi.fn()}
    />
    </MemoryRouter>
  );

describe("MetricPropertyPanel: opciones avanzadas", () => {
  it("Tipo, Consulta y Configuración van plegados; lo importante queda a la vista", () => {
    renderPanel();
    expect(screen.getByText("General")).toBeInTheDocument();
    expect(screen.getByText("Opciones avanzadas")).toBeInTheDocument();
    expect(screen.queryByText("Tipo")).not.toBeInTheDocument();
    expect(screen.queryByText("Consulta")).not.toBeInTheDocument();
    expect(screen.queryByText("Configuración")).not.toBeInTheDocument();
  });

  it("al abrir Opciones avanzadas aparecen Tipo, Consulta y Configuración", () => {
    renderPanel();
    fireEvent.click(screen.getByText("Opciones avanzadas"));
    for (const name of ["Tipo", "Consulta", "Configuración"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("Eliminar no está en la fila de Guardar, va aparte y pide confirmación", () => {
    renderPanel();
    const eliminar = screen.getByRole("button", { name: /Eliminar métrica/ });
    const guardar = screen.getByRole("button", { name: "Guardar" });
    expect(guardar.parentElement?.contains(eliminar)).toBe(false);
    fireEvent.click(eliminar);
    expect(screen.getByText("Eliminar Revenue")).toBeInTheDocument();
  });
});

describe("MetricPropertyPanel: textos y visibilidad (AUD-360, AUD-551)", () => {
  it("avisa que la visibilidad se aplica al instante", () => {
    renderPanel();
    fireEvent.click(screen.getByText("Opciones avanzadas"));
    fireEvent.click(screen.getByRole("button", { name: "Configuración" }));
    expect(screen.getByText(/se aplica al instante/)).toBeInTheDocument();
  });

  it("el miembro lee 'dueño', no 'owner'", () => {
    renderPanel(false);
    // El miembro ve la visibilidad a la vista (sin plegar) y como texto, con la nota de quién puede cambiarla.
    expect(screen.getByText("Solo el dueño de la startup puede cambiar esto.")).toBeInTheDocument();
    expect(screen.queryByText(/owner/)).not.toBeInTheDocument();
  });
});

describe("MetricPropertyPanel: miembro (no dueño) en solo lectura", () => {
  it("el miembro ve los campos de solo lectura, la nota y solo Cerrar: sin Guardar ni Eliminar", () => {
    renderPanel(false);
    expect(screen.getByText("Solo el dueño de la startup puede cambiar esta métrica.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar métrica" })).not.toBeInTheDocument();
    expect(screen.queryByText("Opciones avanzadas")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Cerrar" }).length).toBeGreaterThan(0);
    const name = screen.getByLabelText("Nombre") as HTMLInputElement;
    expect(name).toHaveAttribute("readonly");
    expect(name.value).toBe("Revenue");
    expect((screen.getByLabelText("Descripción") as HTMLTextAreaElement)).toHaveAttribute("readonly");
  });

  it("el dueño sigue editando: campos libres, Guardar y Eliminar métrica", () => {
    renderPanel(true);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar métrica" })).toBeInTheDocument();
    expect(screen.queryByText("Solo el dueño de la startup puede cambiar esta métrica.")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Revenue")).not.toHaveAttribute("readonly");
  });
});

describe("MetricPropertyPanel: encabezado en pantalla angosta", () => {
  it("reserva el lugar de la X de cierre y deja partir el título largo", () => {
    renderPanel(true);
    const title = screen.getByText("Revenue", { selector: "h2" });
    expect(title).toHaveClass("break-words", "min-w-0");
    const header = title.closest("div")?.parentElement as HTMLElement;
    expect(header).toHaveClass("pr-12");
    // Título y acciones en columna en móvil: las acciones pasan a una segunda fila.
    expect(title.parentElement).toHaveClass("flex-col", "sm:flex-row");
  });

  it("Opciones avanzadas tiene área táctil", () => {
    renderPanel(true);
    expect(screen.getByText("Opciones avanzadas").closest("button")).toHaveClass("hit-target");
  });
});
