// Vista previa del PDF del reporte y de los gráficos: solo desarrollo, se quita al cerrar la revisión del PDF.
// App.tsx la registra con import.meta.env.DEV, así que el build de producción no la incluye. No pide sesión, no llama a
// la API y todos los datos son de ejemplo (nada real). El HTML sale de buildReportPdfHtml, el mismo que recibe el backend.
// El PDF se dibuja en un <iframe srcDoc>: es un documento aparte, así que solo ve las fuentes incrustadas en el propio
// HTML (las mismas que recibe WeasyPrint), no las de la aplicación. El indicador de abajo dice si cargaron.
// Los gráficos son los componentes reales con datos ficticios; no necesitan sesión ni API.
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ds";
import { buildReportPdfHtml, type ReportPdfBlock, type ReportPdfInput, type ReportPdfSection } from "@/lib/reportPdf";
import { chartTokenValue } from "@/lib/reportChartGroups";
import { UnitGroupCharts, type ChartSeries } from "@/components/metrics/UnitGroupCharts";
import { MetricHistoryChart } from "@/components/metrics/MetricHistoryChart";
import { MetricValueCard } from "@/components/metrics/MetricValueCard";
import { PortfolioMetricBarChart } from "@/components/investor/PortfolioMetricBarChart";
import type { MetricDef } from "@/lib/metrics";
import type { MetricRequirement } from "@/lib/metricRequirements";
import styles from "./PdfPreview.module.css";

const CASES = [
  { id: "completo", label: "Reporte completo" },
  { id: "una", label: "Una sola tarjeta" },
  { id: "faltante", label: "Dato faltante" },
  { id: "nota", label: "Nota larga" },
  { id: "nombre", label: "Nombre largo" },
  { id: "cifra", label: "Cifra larga" },
] as const;
type CaseId = (typeof CASES)[number]["id"];

const LOGOS = [
  { id: "no", label: "Sin logo (monograma)" },
  { id: "cuadrado", label: "Logo cuadrado" },
  { id: "ancho", label: "Logo ancho" },
  { id: "alto", label: "Logo vertical" },
] as const;
type LogoId = (typeof LOGOS)[number]["id"];

const STATES = [
  { id: "borrador", label: "Borrador" },
  { id: "publicado", label: "Versión publicada" },
  { id: "vivo", label: "Datos actualizados" },
] as const;

const FORMATS = [
  { id: "es", label: "1.234,5" },
  { id: "en", label: "1,234.5" },
] as const;

function block(name: string, unit: string | null, current: number | null, change: number | null): ReportPdfBlock {
  return { name, unit, current, change, spark: [], missingLabel: "Sin dato en abril." };
}

const NOTE_500 =
  "Cerramos abril con el MRR por encima del plan gracias a dos contratos anuales que se firmaron la última semana. " +
  "El churn bajó porque el equipo de soporte empezó a contactar a las cuentas en riesgo antes de la renovación. " +
  "El burn subió por la compra de equipos y por dos contrataciones que estaban previstas para el trimestre siguiente. " +
  "Para mayo esperamos un burn parecido y un cierre de ronda puente. Si algún número no coincide con tu planilla, avísanos antes de publicar.";

function sectionsFor(id: CaseId): ReportPdfSection[] {
  const ingresos = [
    block("MRR", "$", 84000, 4.2),
    block("Churn", "%", 2.1, -0.4),
    block("Clientes activos", null, 312, 6),
    block("ARPA", "USD", 269, 1.5),
    block("Margen bruto", "%", 71.5, 0),
    block("LTV/CAC", "x", 3.4, null),
  ];
  switch (id) {
    case "completo":
      return [
        { title: "Ingresos", subtitle: "Cómo creció el negocio en el mes", blocks: ingresos },
        {
          title: "Caja",
          subtitle: null,
          blocks: [block("Burn", "USD", 52300, -3.1), block("Runway", "meses", 11.4, 0.8), block("Caja disponible", "USD", 596000, null), block("Cobranzas", "$", 61000, 2)],
          notes: "El burn subió por la compra de equipos.",
        },
      ];
    case "una":
      return [{ title: "Ingresos", subtitle: null, blocks: [ingresos[0]] }];
    case "faltante":
      return [
        {
          title: "Ingresos",
          subtitle: null,
          blocks: [ingresos[0], block("Churn", "%", null, null), ingresos[2], block("ARPA", "USD", null, null), ingresos[4], ingresos[5]],
        },
      ];
    case "nota":
      return [{ title: "Ingresos", subtitle: "Resumen del mes", blocks: ingresos, notes: NOTE_500 }];
    case "nombre":
      return [{ title: "Ingresos", subtitle: null, blocks: ingresos.slice(0, 3) }];
    case "cifra":
      return [
        {
          title: "Cifras largas",
          subtitle: null,
          blocks: [
            block("MRR", "$", 84000, 4.2),
            block("Clientes activos", "clientes activos", 12345678.9, 1.2),
            block("Valuación", "USD", 1234567890123.45, null),
            block("Usuarios", null, 1234567890, 2),
            block("Ingresos acumulados", "$", 9876543210.55, 0.5),
            block("Múltiplo", "x", 12345.67, null),
          ],
        },
      ];
  }
}

const LONG_NAME = "Reporte mensual para el directorio y los fondos conectados, con el detalle completo de ingresos, caja y clientes";

// Logos de ejemplo generados aquí, con forma reconocible y sin ser el wordmark de CloudValley: un bloque de color con
// un círculo claro y la inicial. Cuadrado, ancho (4:1) y vertical (1:4).
const LOGO_SIZES: Record<Exclude<LogoId, "no">, [number, number]> = { cuadrado: [192, 192], ancho: [192, 48], alto: [48, 192] };

function tokenColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function makeLogo(id: Exclude<LogoId, "no">): string | null {
  const [w, h] = LOGO_SIZES[id];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = tokenColor("--text-secondary");
  ctx.fillRect(0, 0, w, h);
  const side = Math.min(w, h);
  ctx.fillStyle = tokenColor("--bg");
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, side * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = tokenColor("--text-secondary");
  ctx.font = `${side * 0.34}px ${tokenColor("--font-sans")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("A", w / 2, h / 2);
  return canvas.toDataURL("image/png");
}

function buildInput(id: CaseId, logoDataUrl: string | null, estado: (typeof STATES)[number]["id"], format: "es" | "en"): ReportPdfInput {
  return {
    reportName: id === "nombre" ? LONG_NAME : "Board abril 2026",
    companyName: id === "nombre" ? "Acme Robotics Latinoamérica Sociedad Anónima" : "Acme Robotics",
    logoDataUrl,
    periodLabel: "abril 2026",
    generatedLabel: "5 de diciembre de 2026",
    version: estado === "publicado" ? 3 : null,
    dataAsOfLabel: estado === "vivo" ? "5 de diciembre de 2026" : null,
    numberFormat: format,
    prevPeriodLabel: "marzo",
    sections: sectionsFor(id),
  };
}

// Solo en esta vista: fondo neutro del tema y una separación entre slides. Solo tokens.
const PREVIEW_CSS = `
body { padding: var(--space-6); background: var(--surface-sidebar); }
.slide { margin-bottom: var(--space-6); border: var(--border-width) solid var(--border-strong); }
`;

type FontReport = { loaded: string[]; failed: boolean };

function PdfFrame({ html }: { html: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const [fonts, setFonts] = useState<FontReport | null>(null);
  const srcDoc = useMemo(() => html.replace("</head>", `<style>${PREVIEW_CSS}</style></head>`), [html]);

  const onLoad = async () => {
    const doc = ref.current?.contentDocument;
    if (!doc) return;
    setFonts(null);
    try {
      await Promise.all([doc.fonts.load('400 16px "Inter"'), doc.fonts.load('500 16px "Inter"'), doc.fonts.load('400 16px "Instrument Serif"'), doc.fonts.load('italic 400 16px "Instrument Serif"')]);
      await doc.fonts.ready;
      const loaded = [...new Set([...doc.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")))];
      setFonts({ loaded, failed: !(loaded.includes("Inter") && loaded.includes("Instrument Serif")) });
    } catch {
      setFonts({ loaded: [], failed: true });
    }
    setHeight(doc.documentElement.scrollHeight);
  };

  return (
    <div>
      <p role="status" className={styles.fontStatus} data-testid="font-status">
        {fonts === null
          ? "Comprobando las fuentes incrustadas…"
          : fonts.failed
            ? `Las fuentes incrustadas no cargaron (cargaron: ${fonts.loaded.join(", ") || "ninguna"}). El PDF se vería con fuentes del sistema.`
            : `Fuentes incrustadas cargadas: ${fonts.loaded.join(", ")}. Es lo que recibe el motor del PDF.`}
      </p>
      <iframe
        ref={ref}
        title="Vista previa del PDF"
        srcDoc={srcDoc}
        onLoad={onLoad}
        className={styles.frame}
        style={height ? { height } : undefined}
        data-testid="pdf-frame"
      />
    </div>
  );
}

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className={styles.group}>
      <span className={styles.groupLabel}>{label}</span>
      {options.map((o) => (
        <Button key={o.id} size="sm" variant={o.id === value ? "secondary" : "ghost"} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </Button>
      ))}
    </div>
  );
}

// ---- Gráficos: los componentes reales con datos ficticios ----

const MONTHS = ["nov", "dic", "ene", "feb", "mar", "abr"];

const SERIES: ChartSeries[] = [
  { name: "MRR", unit: "$", spark: [61000, 64500, 70200, 74000, 79000, 84000], current: 84000 },
  { name: "Caja disponible", unit: "USD", spark: [142000, 136000, 131000, 128000, 121000, 116000], current: 116000 },
  { name: "Burn", unit: "USD", spark: [58000, 56000, 55500, null, 53800, 52300], current: 52300 },
  { name: "Cobranzas", unit: "$", spark: [40000, 43000, 48000, 52000, 57000, 61000], current: 61000 },
  { name: "Inversión en equipos", unit: "USD", spark: [null, null, 12000, 9000, 15000, 22000], current: 22000 },
  { name: "Churn", unit: "%", spark: [3.1, 2.8, 2.9, 2.4, 2.2, 2.1], current: 2.1 },
  { name: "Margen bruto", unit: "%", spark: [66, 67.5, null, 69, 70.2, 71.5], current: 71.5 },
];

const HISTORY_METRIC = { id: "mrr", name: "MRR", unit: "USD", metric_type: "input" } as unknown as MetricDef;
const HISTORY = [
  { year: 2026, month: 5, value: 52000 },
  { year: 2026, month: 6, value: 55500 },
  { year: 2026, month: 7, value: 54000 },
  { year: 2026, month: 8, value: 61000 },
  { year: 2026, month: 9, value: 66500 },
  { year: 2026, month: 10, value: 74000 },
  { year: 2026, month: 11, value: 84000 },
];

const REQUIREMENT = { requirement_id: "r1", name: "MRR", value_type: "money", unit: "USD" } as unknown as MetricRequirement;
const BAR_ROWS = [
  { name: "Acme Robotics", value: 84000, status: "reported" },
  { name: "Nube Verde", value: 61000, status: "reported" },
  { name: "Cuenca Labs", value: 23500, status: "reported" },
  { name: "Sin cargar SA", value: null, status: "no_data" },
  { name: "Reservada SRL", value: 99000, status: "hidden" },
];

function ChartsSample() {
  return (
    <div className={styles.charts}>
      <section aria-label="Gráficos por unidad">
        <h3 className={styles.chartTitle}>Gráficos por unidad (siete series: el grupo de USD se parte en dos)</h3>
        <UnitGroupCharts series={SERIES} months={MONTHS} numberFormat={null} numberFormatLoading={false} />
      </section>
      <section aria-label="Historia de una métrica">
        <h3 className={styles.chartTitle}>Historia de una métrica, tamaño grande</h3>
        <MetricHistoryChart metric={HISTORY_METRIC} history={HISTORY} size="lg" numberFormat={null} numberFormatLoading={false} />
        <h3 className={styles.chartTitle}>Historia de una métrica, tamaño chico</h3>
        <MetricHistoryChart metric={HISTORY_METRIC} history={HISTORY} size="sm" numberFormat={null} numberFormatLoading={false} />
      </section>
      <section aria-label="Tarjeta con sparkline">
        <h3 className={styles.chartTitle}>Tarjeta de métrica con sparkline</h3>
        <div className={styles.cardWidth}>
          <MetricValueCard
            name="MRR"
            unit="USD"
            onInfo={() => undefined}
            current={84000}
            missing={[]}
            change={13.5}
            sparkData={[61000, 64500, 70200, 74000, 79000, 84000].map((v) => ({ v }))}
          />
        </div>
      </section>
      <section aria-label="Barras de comparación">
        <h3 className={styles.chartTitle}>Comparación entre startups (una sin dato y una oculta, sin barra)</h3>
        <PortfolioMetricBarChart requirement={REQUIREMENT} rows={BAR_ROWS} />
      </section>
    </div>
  );
}

export default function PdfPreview() {
  const [params, setParams] = useSearchParams();
  const caso = CASES.find((c) => c.id === params.get("caso"))?.id ?? "completo";
  const logo = LOGOS.find((l) => l.id === params.get("logo"))?.id ?? "no";
  const estado = STATES.find((s) => s.id === params.get("estado"))?.id ?? "borrador";
  const formato = FORMATS.find((f) => f.id === params.get("formato"))?.id ?? "es";

  useEffect(() => {
    document.title = "Vista previa del PDF y los gráficos | CloudValley";
  }, []);

  const set = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(key, value);
        return next;
      },
      { replace: true },
    );

  const logoUrl = useMemo(() => (logo === "no" ? null : makeLogo(logo)), [logo]);
  const html = useMemo(() => buildReportPdfHtml(buildInput(caso, logoUrl, estado, formato)), [caso, logoUrl, estado, formato]);
  // El tema lo fija un contenedor (data-theme): los tokens de series cambian solos.
  const themeProbe = chartTokenValue("--chart-1");

  return (
    <main className="page-container">
      <PageHeader
        title="Vista previa del PDF y los gráficos"
        subtitle="Solo desarrollo. Cada slide se ve en su tamaño real, con datos de ejemplo. El PDF final lo genera el backend (WeasyPrint), así que puede haber pequeñas diferencias."
      />
      <div className={styles.controls}>
        <Choice label="Caso" options={CASES} value={caso} onChange={(id) => set("caso", id)} />
        <Choice label="Logo" options={LOGOS} value={logo} onChange={(id) => set("logo", id)} />
        <Choice label="Estado" options={STATES} value={estado} onChange={(id) => set("estado", id)} />
        <Choice label="Formato numérico" options={FORMATS} value={formato} onChange={(id) => set("formato", id)} />
      </div>
      <PdfFrame html={html} />

      <h2 className={styles.sectionTitle} id="graficos">
        Gráficos
      </h2>
      <p className={styles.sectionNote}>
        Son los componentes reales con datos ficticios, sin sesión ni API. Los tooltips aparecen al pasar el puntero. Color de la serie 1 en este tema: {themeProbe ?? "sin leer"}.
      </p>
      <div className={styles.themes}>
        <div className={styles.themeLight} data-testid="charts-light">
          <p className={styles.themeLabel}>Tema claro</p>
          <ChartsSample />
        </div>
        <div className={styles.themeDark} data-theme="dark" data-testid="charts-dark">
          <p className={styles.themeLabel}>Tema oscuro</p>
          <ChartsSample />
        </div>
      </div>
    </main>
  );
}
