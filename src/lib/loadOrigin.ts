// Etiquetas del origen de una carga en los historiales. Mapa cerrado: un origen nuevo del servidor
// no se muestra crudo, cae en "Otro origen" hasta que se agregue aquí.
const ORIGIN_LABELS: Record<string, string> = {
  manual: "Carga manual",
  mcp: "Cargado con IA",
  schedule: "Sincronización",
  admin_correction: "Corrección del equipo de CloudValley",
  admin_deletion: "Eliminado por el equipo de CloudValley",
};

const FALLBACK_LABEL = "Otro origen";

export function loadOriginLabel(origin: string | null | undefined): string {
  if (!origin || !Object.prototype.hasOwnProperty.call(ORIGIN_LABELS, origin)) return FALLBACK_LABEL;
  return ORIGIN_LABELS[origin];
}
