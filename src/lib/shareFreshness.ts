import type { ShareMode } from "@/hooks/useConnectedCompanyMetrics";

/**
 * Rótulos de fecha de las métricas que ve el fondo. Con un reporte fijo los valores son los de la versión enviada:
 * solo se dice cuándo se envió. Con uno mixto se dicen las dos fechas, salvo que sean la misma. Vivo o sin modo:
 * solo la última actualización. Recibe las fechas ya formateadas; una vacía es "sin dato".
 */
export function freshnessLabels(mode: ShareMode | null, sentWhen: string, updatedWhen: string): string[] {
  const sent = mode === "fixed" || mode === "mixed" ? sentWhen : "";
  if (mode === "fixed" && sent) return [`Versión enviada el ${sent}`];
  if (sent && (!updatedWhen || updatedWhen === sent)) return [`Versión enviada el ${sent}`];
  const out: string[] = [];
  if (sent) out.push(`Versión enviada el ${sent}`);
  if (updatedWhen) out.push(`Actualizado el ${updatedWhen}`);
  return out;
}
