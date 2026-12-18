import { useQuery } from "@tanstack/react-query";
import { API_BASE_URL } from "@/lib/apiConfig";
import { HttpError, retryUnlessClientError } from "@/lib/loadError";
import { formatPlanDate } from "@/lib/plans";

// Seats Premium del fondo (`manage-fund-seats`, spec mvp-planes-seats-y-cobros 4.1). Trato de tú (D104).
// El servidor es la autoridad: el cliente solo explica. `fund_id`, rol y fechas nunca se mandan.

export const MANAGE_FUND_SEATS_URL = `${API_BASE_URL}/manage-fund-seats`;
export const SEAT_REASON_MIN = 10;
export const SEAT_REASON_MAX = 500;

export type SeatView = { status: "active"; assigned_at: string | null; min_until: string | null; can_release: boolean };
export type SeatStartup = {
  company_id: string;
  company_name: string | null;
  connection_status: string;
  via: "fund_link" | "fund_invitation" | null;
  seat: SeatView | null;
};
export type SeatQuota = { total: number; used: number; free: number };
export type SeatsData = { quota: SeatQuota; min_months: number | null; startups: SeatStartup[]; next_cursor: string | null };

// Un solo tipo (sin unión discriminada): el proyecto compila sin strictNullChecks.
export type SeatResult<T> = { ok: boolean; status: number; data: T | null; code: string | null; message: string; canReleaseAt: string | null };

const ERRORS: Record<string, string> = {
  startup_not_connected: "Esa startup no está conectada a tu fondo. Recarga la lista.",
  seat_quota_reached: "Tu fondo no tiene cobertura Premium disponible. Para ampliarla, escribe a team@cloudvalley.vc.",
  seats_not_configured: "La cobertura Premium todavía no está configurada. Escribe a team@cloudvalley.vc.",
  seat_credits_not_configured: "La cobertura Premium todavía no está configurada. Escribe a team@cloudvalley.vc.",
  owner_required: "Solo el dueño del fondo puede asignar o quitar cobertura Premium.",
  forbidden: "No tienes permiso para gestionar la cobertura Premium.",
  fund_inactive: "Tu fondo está inactivo. Escribe a team@cloudvalley.vc.",
  reason_required: `El motivo es obligatorio y tiene que tener entre ${SEAT_REASON_MIN} y ${SEAT_REASON_MAX} caracteres.`,
  invalid_request: "No pudimos procesar la solicitud. Recarga la página y prueba de nuevo.",
  seat_not_found: "Esa cobertura Premium ya no existe. Recarga la lista.",
  temporarily_unavailable: "No pudimos completar la operación ahora. Vuelve a intentarlo en un momento.",
};
const NETWORK_MESSAGE = "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo.";

/** "El seat todavía está dentro del período mínimo. Podrás liberarlo desde el 3 de octubre de 2026 (UTC)." */
export function minPeriodMessage(canReleaseAt: string | null): string {
  const date = formatPlanDate(canReleaseAt);
  return date
    ? `La cobertura Premium todavía está dentro del período mínimo. Podrás quitarla desde el ${date} (UTC).`
    : "La cobertura Premium todavía está dentro del período mínimo. No puedes quitarla todavía.";
}

function messageFor(status: number, code: string | null, canReleaseAt: string | null): string {
  if (code === "seat_min_period") return minPeriodMessage(canReleaseAt);
  if (code && ERRORS[code]) return ERRORS[code];
  if (status === 401) return "Tu sesión venció. Ingresa de nuevo para seguir.";
  if (status === 403) return ERRORS.forbidden;
  if (status === 404) return ERRORS.startup_not_connected;
  if (status === 503) return ERRORS.temporarily_unavailable;
  return "No pudimos completar la acción. Prueba de nuevo.";
}

async function send<T>(url: string, init: RequestInit): Promise<SeatResult<T>> {
  try {
    const res = await fetch(url, { ...init, credentials: "include" });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return { ok: true, status: res.status, data: body as T, code: null, message: "", canReleaseAt: null };
    const code = typeof body?.code === "string" ? body.code : null;
    const canReleaseAt = typeof body?.can_release_at === "string" ? body.can_release_at : null;
    return { ok: false, status: res.status, data: null, code, message: messageFor(res.status, code, canReleaseAt), canReleaseAt };
  } catch {
    return { ok: false, status: 0, data: null, code: null, message: NETWORK_MESSAGE, canReleaseAt: null };
  }
}

export function listFundSeats(params: { after?: string | null; limit?: number; only?: "with_seat" | "without_seat" } = {}) {
  const qs = new URLSearchParams();
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.after) qs.set("after", params.after);
  if (params.only) qs.set("only", params.only);
  const q = qs.toString();
  return send<SeatsData>(q ? `${MANAGE_FUND_SEATS_URL}?${q}` : MANAGE_FUND_SEATS_URL, {});
}

function post(action: "assign" | "release", companyId: string, reason: string) {
  return send<{ seat: Record<string, unknown> }>(MANAGE_FUND_SEATS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, company_id: companyId, reason: reason.trim() }),
  });
}
export const assignFundSeat = (companyId: string, reason: string) => post("assign", companyId, reason);
export const releaseFundSeat = (companyId: string, reason: string) => post("release", companyId, reason);

export function isValidSeatReason(reason: string): boolean {
  const n = reason.trim().length;
  return n >= SEAT_REASON_MIN && n <= SEAT_REASON_MAX;
}

/** Texto de cupo: "2 de 5 seats usados. Quedan 3." o el estado explícito de cupo 0. */
export const NO_SEATS_TEXT = "Tu fondo todavía no tiene cobertura Premium. Escribe a team@cloudvalley.vc.";
export const SEATS_FULL_TEXT = "Usaste toda la cobertura Premium de tu fondo. Para ampliarla, escribe a team@cloudvalley.vc.";

/** Cupo en 0 con seats ya asignados (el equipo lo bajó): no es "todavía no tiene seats". */
export function noQuotaWithSeatsText(used: number): string {
  const assigned = used === 1 ? "tiene 1 startup con cobertura Premium" : `tiene ${used} startups con cobertura Premium`;
  return `Tu fondo ya no tiene cobertura Premium disponible y ${assigned}. Para asignar nuevas, escribe a team@cloudvalley.vc.`;
}

export function seatsSummary(q: SeatQuota): string {
  if (q.total === 0) return q.used > 0 ? noQuotaWithSeatsText(q.used) : NO_SEATS_TEXT;
  const left = q.free === 1 ? "Queda 1." : `Quedan ${q.free}.`;
  return `${q.used} de ${q.total} coberturas Premium usadas. ${left}`;
}

/** Primera página de seats del fondo (la usa /plan para el resumen). `enabled` evita pedirla a otros roles. */
export function useFundSeatsQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["fund-seats"],
    queryFn: async () => {
      const r = await listFundSeats({ limit: 100 });
      if (!r.ok) throw new HttpError(r.status);
      if (!r.data || typeof r.data.quota?.total !== "number") throw new HttpError(502); // respuesta que no cumple el contrato: no se inventa un cupo
      return r.data;
    },
    enabled,
    staleTime: 15_000,
    retry: retryUnlessClientError,
  });
}
