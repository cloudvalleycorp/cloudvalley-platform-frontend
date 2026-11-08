// CAPA: navegación pura de la sección Metrics — un solo lugar que sabe qué
// tabs existen y cómo se leen/escriben en la URL, sin tocar red ni estado de
// negocio. `/metrics?tab=...`, default "overview".
export type MetricsTab = "overview" | "sources" | "health" | "explorer";

const VALID_TABS: MetricsTab[] = ["overview", "sources", "health", "explorer"];

export function parseMetricsTab(searchParams: URLSearchParams): MetricsTab {
  const raw = searchParams.get("tab");
  return (VALID_TABS as string[]).includes(raw ?? "") ? (raw as MetricsTab) : "overview";
}

export function metricsTabUrl(tab: MetricsTab): string {
  return tab === "overview" ? "/metrics" : `/metrics?tab=${tab}`;
}

/** Entrada única para conectar la primera planilla: abre Fuentes de datos aunque todavía no haya ninguna. */
export const CONNECT_SHEET_URL = "/metrics?tab=sources&conectar=1";

/**
 * Fuentes y Salud de datos solo existen con planillas conectadas. Con `conectar=1` Fuentes se abre igual:
 * es la puerta para conectar la primera. Sin planillas y sin ese parámetro se cae al Explorador con un aviso.
 */
export function isMetricsSectionUnavailable(tab: MetricsTab, searchParams: URLSearchParams, hasConnections: boolean): boolean {
  if (hasConnections) return false;
  if (tab === "sources") return searchParams.get("conectar") !== "1";
  return tab === "health";
}
