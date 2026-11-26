// Nivel de uso de un cupo (consultas de IA, espacio). Solo con cifras del servidor: sin ellas es "unknown", nunca cero.

/** Desde este uso se avisa que el cupo está cerca. */
export const USAGE_NEAR_RATIO = 0.8;

export type UsageLevel = "normal" | "near" | "exhausted" | "not_configured" | "unknown";

export type UsageInput = {
  used?: number | null;
  limit?: number | null;
  /** El servidor dice que no hay tope cargado. */
  notConfigured?: boolean;
};

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** Nivel de uso a partir de lo que entregó el servidor. Sin cifras válidas es "unknown", nunca un cero. */
export function usageLevel({ used, limit, notConfigured }: UsageInput): UsageLevel {
  if (notConfigured) return "not_configured";
  if (!isCount(used) || !isCount(limit)) return "unknown";
  if (limit === 0 || used >= limit) return "exhausted";
  return used / limit >= USAGE_NEAR_RATIO ? "near" : "normal";
}
