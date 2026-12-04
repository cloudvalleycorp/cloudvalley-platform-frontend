/**
 * Lectura de la sesión con reintentos ante cortes breves (ADR-0043).
 * El 2026-12-04 la puerta de entrada de la API devolvió 503 durante unos dos minutos y la plataforma mostraba el error al primer fallo.
 * Solo se reintenta lo que puede arreglarse solo: sin respuesta (red) o 502, 503 y 504. Un 401, un 403 o un 500 se devuelven de inmediato:
 * repetirlos no cambia el resultado. La petición es un GET sin efectos, así que repetirla es seguro.
 */
export const SESSION_RETRY = { delaysMs: [1000, 3000] };

const TRANSIENT = new Set([502, 503, 504]);

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function fetchSession(url: string): Promise<Response> {
  const { delaysMs } = SESSION_RETRY;
  for (let attempt = 0; ; attempt += 1) {
    const last = attempt >= delaysMs.length;
    try {
      const res = await fetch(url, { credentials: "include" });
      if (last || !TRANSIENT.has(res.status)) return res;
    } catch (error) {
      if (last) throw error;
    }
    await wait(delaysMs[attempt]);
  }
}
