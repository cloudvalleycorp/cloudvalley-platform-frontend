import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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

const renderPanel = () =>
  render(
    <MetricPropertyPanel
      metric={metric}
      creating={false}
      open
      isOwner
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

describe("MetricPropertyPanel: privacidad (B8)", () => {
  const renderWith = (isOwner: boolean) =>
    render(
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
    );
  const openConfig = () => {
    fireEvent.click(screen.getByText("Opciones avanzadas"));
    fireEvent.click(screen.getByRole("button", { name: "Configuración" }));
  };

  it("la persona dueña lee 'fondos conectados', no 'inversores'", () => {
    renderWith(true);
    openConfig();
    expect(screen.getByText("Visible para los fondos conectados")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/inversores conectados/);
  });

  it("un miembro lee quién puede cambiarlo, sin 'owner'", () => {
    renderWith(false);
    openConfig();
    expect(screen.getByText("Visible para los fondos conectados")).toBeInTheDocument();
    expect(screen.getByText("Solo la persona dueña de la startup puede cambiar esto.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\bowner\b|inversores conectados/);
  });
});
