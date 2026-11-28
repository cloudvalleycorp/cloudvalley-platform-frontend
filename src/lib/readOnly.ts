import { TERMS_REQUIRED_CODE, TERMS_REQUIRED_EVENT } from "@/lib/legal";
import { useSyncExternalStore } from "react";
import { API_BASE_URL } from "@/lib/apiConfig";

// Estado de solo lectura de una startup de registro propio (spec mvp-planes-seats-y-cobros 6.7). Trato de tú (D104).
// El servidor es la autoridad: la compuerta de `get_claims` responde 403 con `code: "plan_read_only"` a toda escritura.
// Aquí solo se explica ese estado y se evita ofrecer botones que el servidor va a rechazar.
//
// Dos fuentes alimentan un único almacén (sin dependencia de React Query, para poder leerlo desde cualquier componente):
//  1. `access` de `get-plan` (lo publica PlanAccessBanner). Hoy `public_view` del backend NO lo expone: ver el handoff en el informe.
//  2. El primer 403 `plan_read_only` de cualquier escritura (guardia de fetch de este archivo, un solo lugar).
//
// INVENTARIO de controles de escritura por pantalla (se deshabilitan con useReadOnly; siguen activos los de lectura y descarga).
// Punto de partida de la spec 6.7, contrastado con las URL de escritura de src/lib y src/hooks:
//   Metrics y Sources    cargar, editar y borrar valores; conectar, sincronizar y mapear planillas; definir métricas.
//                        Siguen: ver, filtrar, descargar la planilla original.
//   Reporting/ReportEditor crear, editar, publicar, compartir y borrar. Siguen: ver y exportar PDF.
//   DataRoom             subir, crear carpetas, compartir, verificar y borrar. Siguen: ver y descargar.
//   Roadmap              crear, editar y cumplir tareas. Sigue: ver.
//   Settings y Account   perfil de la startup, miembros, invitar, regenerar código. Siguen: ver.
//   Asistente (panel)    preguntas con IA y propuestas. Sigue: ver el historial.
//   Connections e Invitations  ninguno: solicitar o aprobar conexiones y aceptar invitaciones siguen activos (READ_ONLY_ALLOWED).
// Aplicado en esta entrega: Reporting (crear), DataRoom (subir), Roadmap (nueva tarea). El resto sigue protegido por el servidor y por el
// aviso global del 403; se enchufa con el mismo hook sin cambios de contrato.

export const PLAN_READ_ONLY_CODE = "plan_read_only";

export type PlanAccess = "active" | "read_only";

export type ReadOnlyState = {
  /** `access` informado por get-plan, o null si todavía no se sabe o el servidor no lo publica. */
  access: PlanAccess | null;
  /** `read_only_reason` de get-plan (`plan_expired` o `no_plan`), si viene. */
  reason: string | null;
  /** El servidor ya rechazó una escritura con plan_read_only en esta sesión de la pestaña. */
  blockedByServer: boolean;
  /** El aviso global del 403 está abierto. */
  noticeOpen: boolean;
};

const INITIAL: ReadOnlyState = { access: null, reason: null, blockedByServer: false, noticeOpen: false };

let state: ReadOnlyState = INITIAL;
const listeners = new Set<() => void>();

function set(next: Partial<ReadOnlyState>) {
  const merged = { ...state, ...next };
  if (merged.access === state.access && merged.reason === state.reason && merged.blockedByServer === state.blockedByServer && merged.noticeOpen === state.noticeOpen) return;
  state = merged;
  listeners.forEach((l) => l());
}

export function getReadOnlyState(): ReadOnlyState {
  return state;
}

export function subscribeReadOnly(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useReadOnlyState(): ReadOnlyState {
  return useSyncExternalStore(subscribeReadOnly, getReadOnlyState, getReadOnlyState);
}

/** Lo que dice get-plan. `active` explícito levanta también la marca puesta por un 403 anterior (el plan ya cambió). */
export function setPlanAccess(access: PlanAccess | null, reason: string | null = null) {
  if (access === "active") set({ access, reason: null, blockedByServer: false });
  else set({ access, reason });
}

/** El servidor rechazó una escritura por solo lectura: se marca y se abre el aviso. */
export function reportServerReadOnly() {
  set({ blockedByServer: true, noticeOpen: true });
}

export function dismissReadOnlyNotice() {
  set({ noticeOpen: false });
}

/** Al cerrar sesión o cambiar de cuenta nada del estado anterior sobrevive. */
export function resetReadOnly() {
  state = INITIAL;
  listeners.forEach((l) => l());
}

export function isReadOnlyNow(s: ReadOnlyState = state): boolean {
  return s.access === "read_only" || s.blockedByServer;
}

// ---------------------------------------------------------------------------
// Guardia de fetch: un solo lugar para el 403 plan_read_only.
// Hay muchos `fetch` directos en el repo; envolver `window.fetch` una vez evita tocar cada llamada. La respuesta original se devuelve
// intacta (se lee una copia), así cada pantalla sigue manejando su error como siempre y el trabajo en pantalla no se pierde.
// No cierra la sesión ni redirige.
// ---------------------------------------------------------------------------

const GUARD_FLAG = "__cvReadOnlyGuard";

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

export function installReadOnlyFetchGuard(target: { fetch: typeof fetch } = window): void {
  const current = target.fetch as typeof fetch & { [GUARD_FLAG]?: boolean };
  if (current[GUARD_FLAG]) return;
  const original = current.bind(target);
  const guarded = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await original(input, init);
    if (res.status === 403 && requestUrl(input).startsWith(API_BASE_URL)) {
      try {
        void res
          .clone()
          .json()
          .then((body: unknown) => {
            const code = (body as { code?: unknown } | null)?.code;
            if (code === PLAN_READ_ONLY_CODE) reportServerReadOnly();
            // D122: la compuerta legal relee el estado y se muestra.
            if (code === TERMS_REQUIRED_CODE) window.dispatchEvent(new CustomEvent(TERMS_REQUIRED_EVENT));
          })
          .catch(() => {});
      } catch {
        // una respuesta sin cuerpo clonable no es plan_read_only
      }
    }
    return res;
  }) as typeof fetch & { [GUARD_FLAG]?: boolean };
  guarded[GUARD_FLAG] = true;
  target.fetch = guarded;
}
