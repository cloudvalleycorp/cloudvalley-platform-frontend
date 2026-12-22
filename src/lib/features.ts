import { useQuery } from "@tanstack/react-query";
import { LIST_GOOGLE_ACCOUNTS_URL } from "@/lib/sheetsIntegration";

// Premium (D56, D62, D71): lo que lee planillas y archivos. El servidor decide: responde 403 con
// code "ai_feature_locked" (la empresa no tiene el plan) o 503 con "feature_check_failed" (no pudo verificarlo,
// se puede reintentar y NO significa que no sea premium).
// El texto no presenta Premium como algo que se compra en línea. Tuteo en la página de la startup (decisión del dueño).
export const PREMIUM_LOCKED_MESSAGE = "Esta función es parte de Premium.";

/**
 * Interruptor único de la interfaz de planillas (ADR-0072, D170, decisión del dueño del 2026-12-14: "solo ocúltalo, no lo borres").
 * En false se oculta todo lo que ofrece leer, subir, conectar o sincronizar planillas (Excel, CSV, Google Sheets).
 * No se borra código, rutas de servidor ni datos: el origen histórico de valores ya cargados se sigue mostrando.
 * Volver a true restaura la interfaz de planillas en las páginas. El menú lateral ya no tiene el grupo Métricas (D213):
 * para volver a ofrecer Fuentes y Salud de datos allí, hay que reactivar METRICS_SUB_ITEMS en AppSidebar.tsx.
 */
export const SHEETS_VISIBLE: boolean = false;
export const AI_FEATURE_LOCKED = "ai_feature_locked";
export const FEATURE_CHECK_FAILED = "feature_check_failed";

function codeOf(body: unknown): string | null {
  const c = (body as { code?: unknown } | null | undefined)?.code;
  return typeof c === "string" ? c : null;
}

/** ¿El servidor dijo que la función es premium y la startup no la tiene? (403, o el 400 de connect-sheets). */
export function isPremiumLocked(status: number, body: unknown): boolean {
  return (status === 403 || status === 400) && codeOf(body) === AI_FEATURE_LOCKED;
}

/** ¿No se pudo verificar el plan? Es un error reintentable, no un bloqueo premium. */
export function isFeatureCheckFailed(status: number, body: unknown): boolean {
  return status === 503 && codeOf(body) === FEATURE_CHECK_FAILED;
}

/**
 * Estado premium de la startup, derivado de lo que ya existe: `list-google-accounts` informa `source_enabled`
 * (el interruptor "planillas" que maneja el admin). Si la consulta falla NO se asume bloqueo: `failed` permite reintentar.
 * `enabled` false (un miembro que no es dueño no puede leer ese listado): no se consulta y no se afirma ningún bloqueo.
 */
export function usePremiumStatus(companyId: string | null, enabled = true) {
  const query = useQuery({
    queryKey: ["premium-status", companyId],
    enabled: !!companyId && enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<boolean> => {
      const res = await fetch(`${LIST_GOOGLE_ACCOUNTS_URL}?company_id=${encodeURIComponent(companyId as string)}`, { credentials: "include" });
      if (!res.ok) throw new Error("premium-status");
      const data = (await res.json()) as { source_enabled?: unknown };
      return data?.source_enabled !== false;
    },
  });
  return {
    loading: query.isLoading,
    failed: query.isError,
    locked: query.data === false,
    retry: () => void query.refetch(),
  };
}
