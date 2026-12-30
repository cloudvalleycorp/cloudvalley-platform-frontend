import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SharedReportView } from "@/components/investor/SharedReportView";
import type { MetricDef } from "@/lib/metrics";

const DEFS = { rev: { id: "rev", name: "Revenue", unit: null } as unknown as MetricDef };
const SECTIONS = [{ title: "Resumen", subtitle: null, blocks: [{ metric_id: "rev" }] }];

const base = {
  unavailable: false,
  snapshotMissing: false,
  mode: "live" as const,
  sections: SECTIONS,
  publishedAt: "2026-10-01T12:00:00+00:00",
  dataUpdatedAt: "2026-10-20T12:00:00+00:00",
  valuesSnapshot: null,
  metricById: DEFS,
  periodStr: "2026-10",
  numberFormat: "es" as const,
  timezone: "UTC",
  renderLive: () => <div>valores en vivo</div>,
};

describe("SharedReportView", () => {
  it("Siempre al día: valores en vivo y Actualizado el, sin Enviado el", () => {
    render(<SharedReportView {...base} />);
    expect(screen.getByText("valores en vivo")).toBeInTheDocument();
    expect(screen.getByText("Actualizado el 20 de octubre de 2026")).toBeInTheDocument();
    expect(screen.queryByText(/Enviado el/)).not.toBeInTheDocument();
  });

  it("Siempre al día sin data_updated_at no muestra fecha", () => {
    render(<SharedReportView {...base} dataUpdatedAt={null} />);
    expect(screen.queryByText(/Actualizado el/)).not.toBeInTheDocument();
  });

  it("Como lo enviaste: lee el snapshot, no los valores en vivo, y dice Enviado el", () => {
    render(<SharedReportView {...base} mode="fixed" valuesSnapshot={{ "2026-10": { rev: { USD: 1000 } } }} />);
    expect(screen.queryByText("valores en vivo")).not.toBeInTheDocument();
    expect(screen.getByText("USD 1.000")).toBeInTheDocument();
    expect(screen.getByText("Enviado el 1 de octubre de 2026. Esta versión quedó fija.")).toBeInTheDocument();
    expect(screen.queryByText(/Actualizado el/)).not.toBeInTheDocument();
  });

  it("Como lo enviaste sin snapshot no inventa valores: muestra Sin dato", () => {
    render(<SharedReportView {...base} mode="fixed" valuesSnapshot={null} />);
    expect(screen.getByText("Sin dato")).toBeInTheDocument();
  });

  it("Update revocado o sin acceso: dice 'no disponible por ahora' con la terminología del fondo y sin afirmar la causa (AUD-563)", () => {
    const { container } = render(<SharedReportView {...base} unavailable sections={null} />);
    expect(screen.getByText("Este Update no está disponible por ahora.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/dejó de compartir este reporte/);
  });

  it("409 snapshot_missing: no promete una versión nueva que quizá nunca llegue (AUD-563)", () => {
    const { container } = render(<SharedReportView {...base} snapshotMissing sections={null} />);
    expect(screen.getByText("Este Update no está disponible por ahora.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/enviando una versión nueva/);
  });

  it("sin secciones dice Update, no reporte (AUD-563)", () => {
    render(<SharedReportView {...base} sections={[]} />);
    expect(screen.getByText("Este Update todavía no tiene secciones.")).toBeInTheDocument();
  });

  it("el texto visible no usa los nombres internos", () => {
    const { container } = render(<SharedReportView {...base} mode="fixed" valuesSnapshot={{}} />);
    expect(container.textContent).not.toMatch(/snapshot|\blive\b|\bfixed\b|congelad/i);
  });
});
