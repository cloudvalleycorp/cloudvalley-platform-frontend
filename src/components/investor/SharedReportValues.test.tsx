import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SharedReportFreshness, SharedSnapshotSections } from "@/components/investor/SharedReportValues";
import type { MetricDef } from "@/lib/metrics";

const def = (id: string, name: string, unit: string | null = null): MetricDef => ({ id, name, unit }) as unknown as MetricDef;
const SECTIONS = [{ title: "Resumen", subtitle: null, blocks: [{ metric_id: "rev" }, { metric_id: "churn" }, { metric_id: "cash" }] }];
const DEFS = { rev: def("rev", "Revenue"), churn: def("churn", "Churn", "%"), cash: def("cash", "Caja") };

describe("SharedReportFreshness", () => {
  it("Como lo enviaste: Enviado el con la fecha en el huso de la empresa y que quedó fija", () => {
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
    expect(screen.getByText("USD 100")).toBeInTheDocument();
    expect(screen.getByText("ARS 90.000")).toBeInTheDocument();
    expect(screen.queryByText(/90\.100/)).not.toBeInTheDocument();
  });

  it("una calculada bajo none usa la unidad de su definición", () => {
    render(
      <SharedSnapshotSections sections={SECTIONS} metricById={DEFS} valuesSnapshot={{ "2026-10": { churn: { none: 4.2 } } }} periodStr="2026-10" numberFormat="en" />
    );
    expect(screen.getByText("4.2%")).toBeInTheDocument();
  });
});
