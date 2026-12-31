// Borrado en bloque del admin (una petición por elemento): cuenta aciertos y fallos reales. Un 4xx o 5xx no es éxito.
const BULK_BATCH_SIZE = 4;

export async function runBulkRequests(
  ids: string[],
  request: (id: string) => Promise<Response>,
): Promise<{ ok: string[]; failed: string[]; unconfirmed: string[]; sessionExpired: boolean }> {
  // En lotes en serie: una petición por elemento sin tope saturaba el servidor (límite de 20 vCPU por región).
  const results: PromiseSettledResult<Response>[] = [];
  for (let i = 0; i < ids.length; i += BULK_BATCH_SIZE) {
    results.push(...(await Promise.allSettled(ids.slice(i, i + BULK_BATCH_SIZE).map(request))));
  }
  const ok: string[] = [];
  const failed: string[] = [];
  // Subconjunto de `failed`: un 5xx o la falta de respuesta no prueba que no se aplicó (un 4xx sí).
  const unconfirmed: string[] = [];
  let sessionExpired = false;
  results.forEach((r, i) => {
    if (r.status === "fulfilled" && r.value.ok) ok.push(ids[i]);
    else {
      failed.push(ids[i]);
      if (r.status === "rejected" || r.value.status >= 500) unconfirmed.push(ids[i]);
    }
    if (r.status === "fulfilled" && r.value.status === 401) sessionExpired = true;
  });
  return { ok, failed, unconfirmed, sessionExpired };
}

const MAX_LISTED = 10;

/** Opciones de los avisos de error de acciones en bloque: nombran qué falló, así que se quedan lo suficiente para leerlos. */
export const BULK_ERROR_TOAST = { duration: 12000 } as const;

/** "A, B y C" o, pasados 10, "A, B, ... y 4 más": la misma regla para desactivar y eliminar en bloque. */
export function namesList(names: string[]): string {
  const shown = names.slice(0, MAX_LISTED);
  const rest = names.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} y ${rest} más` : shown.length > 1 ? `${shown.slice(0, -1).join(", ")} y ${shown[shown.length - 1]}` : shown.join("");
}

/** "Se van a eliminar: A, B, C y 4 más." (o el verbo que se pase) para la confirmación de una acción en bloque: nombra lo afectado. */
export function affectedSummary(names: string[], verb = "eliminar"): string {
  return `Se van a ${verb}: ${namesList(names)}.`;
}
