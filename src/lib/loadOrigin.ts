// Etiquetas del origen de una carga en los historiales. Mapa cerrado: un origen nuevo del servidor
// no se muestra crudo, cae en "Otro origen" hasta que se agregue aquí.
const ORIGIN_LABELS: Record<string, string> = {
  manual: "Carga manual",
  mcp: "Carga desde una IA",
  schedule: "Actualización automática",
  cron: "Actualización automática",
  workbook_import: "Planilla cargada",
  workbook_undo: "Deshacer de una planilla",
  // admin_correction y admin_deletion solo se escriben en la base `financial`; se dejan por si llegan a esta tabla.
  admin_correction: "Corrección del equipo de CloudValley",
  admin_deletion: "Eliminado por el equipo de CloudValley",
};

const FALLBACK_LABEL = "Otro origen";

export function loadOriginLabel(origin: string | null | undefined): string {
  if (!origin || !Object.prototype.hasOwnProperty.call(ORIGIN_LABELS, origin)) return FALLBACK_LABEL;
  return ORIGIN_LABELS[origin];
}
