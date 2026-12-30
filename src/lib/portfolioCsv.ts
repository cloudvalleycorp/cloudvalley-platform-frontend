import type { MetricRequirement, PortfolioDashboardRow } from "@/lib/metricRequirements";

// Una celda de texto que empieza con = + - @ (o tabulación / retorno) la ejecutaría Excel como fórmula. Los nombres de
// startup y de métrica los escribe un tercero: se les antepone un apóstrofo para que se lean como texto.
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvText(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

// Un número no es texto de un tercero: va tal cual (un -5 legítimo no lleva apóstrofo).
function csvNumber(value: number): string {
  return `"${String(value)}"`;
}

export const CSV_NOT_APPLICABLE = "No aplica";
export const CSV_NO_DATA = "Sin dato";
export const CSV_HIDDEN = "No visible";

const appliesTo = (r: Pick<MetricRequirement, "target_startup_ids">, companyId: string) =>
  !r.target_startup_ids || r.target_startup_ids.length === 0 || r.target_startup_ids.includes(companyId);

/**
 * CSV del portfolio. Empieza con BOM UTF-8 (Excel lee bien los acentos). Distingue "No aplica" (el requisito no se le exige
 * a esa startup), "No visible" (la startup lo ocultó) y "Sin dato" (se exige y no hay valor): nunca una celda vacía ambigua.
 */
export function buildPortfolioCsv(
  companies: { id: string; name: string }[],
  mandatory: Pick<MetricRequirement, "requirement_id" | "name" | "target_startup_ids">[],
  rowByKey: Map<string, PortfolioDashboardRow>,
  period: string
): string {
  const lines = [["Startup", ...mandatory.map((r) => r.name)].map(csvText).join(",")];
  for (const c of companies) {
    const cells = [
      csvText(c.name),
      ...mandatory.map((r) => {
        if (!appliesTo(r, c.id)) return csvText(CSV_NOT_APPLICABLE);
        const row = rowByKey.get(`${c.id}|${r.requirement_id}`);
        if (row?.compliance_status[period] === "hidden") return csvText(CSV_HIDDEN);
        const value = row?.values[period];
        return typeof value === "number" ? csvNumber(value) : csvText(CSV_NO_DATA);
      }),
    ];
    lines.push(cells.join(","));
  }
  return `\uFEFF${lines.join("\n")}`;
}
