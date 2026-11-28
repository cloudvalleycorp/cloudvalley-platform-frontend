// Borrado en bloque del admin (una petición por elemento): cuenta aciertos y fallos reales. Un 4xx o 5xx no es éxito.
export async function runBulkRequests(
  ids: string[],
  request: (id: string) => Promise<Response>,
): Promise<{ ok: string[]; failed: string[]; sessionExpired: boolean }> {
  const results = await Promise.allSettled(ids.map(request));
  const ok: string[] = [];
  const failed: string[] = [];
  let sessionExpired = false;
  results.forEach((r, i) => {
    if (r.status === "fulfilled" && r.value.ok) ok.push(ids[i]);
    else failed.push(ids[i]);
    if (r.status === "fulfilled" && r.value.status === 401) sessionExpired = true;
  });
  return { ok, failed, sessionExpired };
}
