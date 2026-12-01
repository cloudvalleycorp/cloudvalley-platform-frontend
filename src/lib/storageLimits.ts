import { formatBytes } from "@/lib/bytes";
import { PLAN_CONTACT_EMAIL, type GetPlanResponse } from "@/lib/plans";
import { usageLevel, type UsageLevel } from "@/lib/usage";

// Espacio para documentos (Data Room y planillas subidas). Contrato real: backend `shared/storage_limits.py`.
// Un límite ausente o null no se muestra ni se inventa un valor en el cliente.

export const STORAGE_FULL_MESSAGE = `Esta subida supera el espacio de tu plan. Todo lo que ya has cargado sigue disponible. Puedes borrar archivos propios o escribir a ${PLAN_CONTACT_EMAIL}.`;
export const STORAGE_EXHAUSTED_NOTE = "Llegaste al espacio de tu plan. Todo lo que ya has cargado sigue disponible.";
export const STORAGE_NEAR_MESSAGE = "Puedes seguir subiendo.";
export const STORAGE_CHECK_FAILED_MESSAGE = "No pudimos comprobar el espacio disponible. Intenta de nuevo en unos minutos.";
export const STORAGE_PLAN_DEPENDENT = "Según tu plan";

/** Códigos de error de subida por límite de plan (409 y 413). */
export const STORAGE_LIMIT_CODES = ["storage_limit_reached", "documents_limit_reached", "workbooks_limit_reached"] as const;

/** Mensaje para un código de límite del servidor, o null si no es de límites. `file_too_large` lo resuelve uploadValidation. */
export function storageCodeMessage(code: unknown): string | null {
  if (typeof code === "string" && (STORAGE_LIMIT_CODES as readonly string[]).includes(code)) return STORAGE_FULL_MESSAGE;
  if (code === "storage_check_failed") return STORAGE_CHECK_FAILED_MESSAGE;
  return null;
}

export type StorageModel = {
  level: UsageLevel;
  used: number | null;
  limit: number | null;
  summary: string;
  /** Aviso adicional según el nivel (cerca o lleno). */
  note: string | null;
};

/**
 * Modelo del medidor de espacio a partir de `get-plan`. Devuelve null cuando no hay nada que mostrar:
 * el servidor no envió las claves, o la cuenta no tiene tope de espacio.
 */
export function storageModel(resp: GetPlanResponse | undefined): StorageModel | null {
  if (!resp) return null;
  if (resp.storage_state === "check_failed") {
    return { level: "unknown", used: null, limit: null, summary: STORAGE_CHECK_FAILED_MESSAGE, note: null };
  }
  const limit = resp.limits?.storage_bytes_max;
  const used = resp.usage?.bytes;
  if (typeof limit !== "number" || typeof used !== "number") return null;
  const level = usageLevel({ used, limit });
  return {
    level,
    used,
    limit,
    summary: `Estás usando ${formatBytes(used)} de ${formatBytes(limit)} de espacio para tus documentos.`,
    note: level === "near" ? STORAGE_NEAR_MESSAGE : level === "exhausted" ? STORAGE_EXHAUSTED_NOTE : null,
  };
}

/** Valores de la fila "Espacio para tus documentos" por plan: solo el del plan vigente, que es el único que entrega el servidor. */
export function storagePlanValues(resp: GetPlanResponse | undefined, effectiveTier: "basic" | "premium" | null): { basic: string; premium: string } {
  const limit = resp?.limits?.storage_bytes_max;
  const value = typeof limit === "number" ? formatBytes(limit) : STORAGE_PLAN_DEPENDENT;
  return {
    basic: effectiveTier === "basic" ? value : STORAGE_PLAN_DEPENDENT,
    premium: effectiveTier === "premium" ? value : STORAGE_PLAN_DEPENDENT,
  };
}

/**
 * Mensaje de un error de subida por límite del plan, a partir del cuerpo de la respuesta (409 o 413) o null si no es de límites.
 * `file_too_large` con `limit` es el tope por archivo del plan; sin `limit` lo resuelve `uploadCodeMessage` (tope global).
 */
export function storageLimitMessage(body: unknown): string | null {
  const b = (body ?? {}) as { code?: unknown; limit?: unknown };
  const byCode = storageCodeMessage(b.code);
  if (byCode) return byCode;
  if (b.code === "file_too_large" && typeof b.limit === "number" && b.limit > 0) {
    return `Este archivo supera el tamaño máximo de tu plan (${formatBytes(b.limit)}). Todo lo que ya has cargado sigue disponible. Puedes elegir un archivo más liviano o escribir a ${PLAN_CONTACT_EMAIL}.`;
  }
  return null;
}
