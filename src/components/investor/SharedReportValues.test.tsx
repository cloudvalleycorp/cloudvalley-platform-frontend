import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SharedReportFreshness, SharedSnapshotSections } from "@/components/investor/SharedReportValues";
import type { MetricDef } from "@/lib/metrics";

const def = (id: string, name: string, unit: string | null = null, value_type: string | null = null): MetricDef =>
  ({ id, name, unit, value_type }) as unknown as MetricDef;
const SECTIONS = [{ title: "Resumen", subtitle: null, blocks: [{ metric_id: "rev" }, { metric_id: "churn" }, { metric_id: "cash" }] }];
const DEFS = { rev: def("rev", "Revenue", "USD", "money"), churn: def("churn", "Churn", "%"), cash: def("cash", "Caja") };

describe("SharedReportFreshness", () => {
  it("Como lo enviaste: Enviado el con la fecha en el huso de la startup y que quedó fija", () => {
    // 2026-11-01 02:00 UTC es 31 de octubre en Buenos Aires
    render(
      <SharedReportFreshness mode="fixed" publishedAt="2026-11-01T02:00:00+00:00" dataUpdatedAt="2026-11-02T00:00:00+00:00" timezone="America/Argentina/Buenos_Aires" />
    );
    expect(screen.getByText(/Enviado el 31 de octubre de 2026\. Esta versión quedó fija\./)).toBeInTheDocument();
    expect(screen.queryByText(/Actualizado el/)).not.toBeInTheDocument();
  });

  it("Siempre al día: Actualizado el y nunca Enviado el", () => {
    render(<SharedReportFreshness mode="live" publishedAt="2026-10-01T12:00:00+00:00" dataUpdatedAt="2026-10-20T12:00:00+00:00" timezone="UTC" />);
    expect(screen.getByText("Actualizado el 20 de octubre de 2026")).toBeInTheDocument();
    expect(screen.queryByText(/Enviado el/)).not.toBeInTheDocument();
  });

  it("Siempre al día con data_updated_at null no muestra fecha", () => {
    const { container } = render(<SharedReportFreshness mode="live" publishedAt="2026-10-01T12:00:00+00:00" dataUpdatedAt={null} timezone="UTC" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("SharedSnapshotSections: nota de la sección (ADR-0056)", () => {
  it("la nota que sale en el PDF también se ve en la pantalla del fondo, como texto simple", () => {
    const sections = [{ title: "Resumen", subtitle: null, blocks: [{ metric_id: "rev" }], notes: "El churn bajó por soporte proactivo." }];
    render(<SharedSnapshotSections sections={sections} metricById={DEFS} valuesSnapshot={{ "2026-10": { rev: { USD: 1 } } }} periodStr="2026-10" numberFormat="es" />);
    expect(screen.getByText("El churn bajó por soporte proactivo.")).toBeInTheDocument();
    expect(screen.queryByText(/Comentario de la startup/)).not.toBeInTheDocument();
  });

  it("una nota solo con espacios no se muestra", () => {
    const sections = [{ title: "Resumen", subtitle: null, blocks: [{ metric_id: "rev" }], notes: "   " }];
    const { container } = render(<SharedSnapshotSections sections={sections} metricById={DEFS} valuesSnapshot={null} periodStr="2026-10" numberFormat="es" />);
    expect(container.querySelectorAll("p.whitespace-pre-line")).toHaveLength(0);
  });
});

describe("SharedSnapshotSections", () => {
  const snapshot = { "2026-10": { rev: { USD: 1500 }, churn: { none: null } } };

  it("muestra los valores enviados, Sin dato para null y para una métrica ausente, nunca 0", () => {
    render(<SharedSnapshotSections sections={SECTIONS} metricById={DEFS} valuesSnapshot={snapshot} periodStr="2026-10" numberFormat="es" />);
    expect(screen.getByText("USD 1.500")).toBeInTheDocument();
    expect(screen.getAllByText("Sin dato")).toHaveLength(2);
    expect(screen.queryByText(/^0$/)).not.toBeInTheDocument();
  });

  it("un período ausente del snapshot es Sin dato en todo", () => {
    render(<SharedSnapshotSections sections={SECTIONS} metricById={DEFS} valuesSnapshot={snapshot} periodStr="2026-09" numberFormat="es" />);
    expect(screen.getAllByText("Sin dato")).toHaveLength(3);
  });

  it("dos monedas en el mismo período se muestran ambas con su código, sin sumar", () => {
    render(
      <SharedSnapshotSections
        sections={SECTIONS}
        metricById={DEFS}
        valuesSnapshot={{ "2026-10": { rev: { USD: 100, ARS: 90000 } } }}
        periodStr="2026-10"
        numberFormat="es"
      />
    );
    expect(screen.getByText("USD 100,00")).toBeInTheDocument();
    expect(screen.getByText("ARS 90.000")).toBeInTheDocument();
    expect(screen.queryByText(/90\.100/)).not.toBeInTheDocument();
  });

  it("none se muestra sin moneda aunque la definición diga USD, y USD con su código", () => {
    const { rerender } = render(
      <SharedSnapshotSections sections={SECTIONS} metricById={DEFS} valuesSnapshot={{ "2026-10": { rev: { none: 15000 } } }} periodStr="2026-10" numberFormat="es" />
    );
    expect(screen.getByText("15.000 (sin moneda)")).toBeInTheDocument();
    expect(screen.queryByText(/USD/)).not.toBeInTheDocument();
    rerender(
      <SharedSnapshotSections sections={SECTIONS} metricById={DEFS} valuesSnapshot={{ "2026-10": { rev: { USD: 15000 } } }} periodStr="2026-10" numberFormat="es" />
    );
    expect(screen.getByText("USD 15.000")).toBeInTheDocument();
    expect(screen.queryByText(/sin moneda/)).not.toBeInTheDocument();
  });

  it("none y una moneda juntas se muestran ambas, cada una como corresponde", () => {
    render(
      <SharedSnapshotSections sections={SECTIONS} metricById={DEFS} valuesSnapshot={{ "2026-10": { rev: { none: 5, ARS: 7 } } }} periodStr="2026-10" numberFormat="en" />
    );
    expect(screen.getByText("5.00 (sin moneda)")).toBeInTheDocument();
    expect(screen.getByText("ARS 7.00")).toBeInTheDocument();
  });

  it("formato de números es y en", () => {
    const snap = { "2026-10": { rev: { USD: 1234567.5 } } };
    const { rerender } = render(<SharedSnapshotSections sections={SECTIONS} metricById={DEFS} valuesSnapshot={snap} periodStr="2026-10" numberFormat="es" />);
    expect(screen.getByText("USD 1.234.568")).toBeInTheDocument();
    rerender(<SharedSnapshotSections sections={SECTIONS} metricById={DEFS} valuesSnapshot={snap} periodStr="2026-10" numberFormat="en" />);
    expect(screen.getByText("USD 1,234,568")).toBeInTheDocument();
  });

  it("una métrica que no es un monto (porcentaje) bajo none usa su unidad, sin decir sin moneda", () => {
    render(
      <SharedSnapshotSections sections={SECTIONS} metricById={DEFS} valuesSnapshot={{ "2026-10": { churn: { none: 4.2 } } }} periodStr="2026-10" numberFormat="en" />
    );
    expect(screen.getByText("4.2%")).toBeInTheDocument();
  });
});

describe("SharedSnapshotSections: métricas que ya no existen (AUD-290)", () => {
  const snapshot = { "2026-10": { rev: { USD: 1 } } };
  it("no las oculta en silencio: avisa cuántas no se pueden mostrar", () => {
    render(<SharedSnapshotSections sections={SECTIONS} metricById={{ rev: DEFS.rev }} valuesSnapshot={snapshot} periodStr="2026-10" numberFormat="es" />);
    expect(screen.getByText("Revenue")).toBeInTheDocument();
    expect(screen.getByText("2 métricas de esta sección ya no están disponibles en la startup.")).toBeInTheDocument();
  });

  it("si ninguna existe, no dice que la sección no tiene métricas", () => {
    render(<SharedSnapshotSections sections={SECTIONS} metricById={{}} valuesSnapshot={snapshot} periodStr="2026-10" numberFormat="es" />);
    expect(screen.getByText("Las métricas de esta sección ya no están disponibles en la startup.")).toBeInTheDocument();
    expect(screen.queryByText("Sin métricas en esta sección.")).not.toBeInTheDocument();
  });
});
