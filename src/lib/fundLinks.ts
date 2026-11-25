import { MANAGE_FUND_INVITATIONS_URL, postJson, send, type InvitationResult } from "@/lib/fundInvitations";

// Enlaces del fondo hacia startups (contrato real: `manage-fund-invitations`, acciones create_link y revoke_link, GET entity=links).
// El servidor fija `kind` y `fund_id`. La URL (con el token) se devuelve UNA sola vez al crear: no se guarda ni se vuelve a pedir.
// La lista nunca trae la URL ni el token: si se pierde, se revoca el enlace y se crea otro. No hay `update_link`.

export const LINK_TTL_RANGE = { min: 1, max: 90, default: 30 } as const;
export const LINK_DEFAULT_USES = 10;
export const LINK_LABEL_MAX = 60;
export const LINK_REASON_MIN = 3;
export const LINK_REASON_MAX = 200;
export const LINK_NOTE_MAX = 200;
export const MAX_ACTIVE_LINKS = 5;

export type FundLinkStatus = "active" | "expired" | "revoked" | "exhausted";
export type FundLink = {
  link_id: string;
  label: string;
  status: FundLinkStatus | string;
  uses: number;
  max_uses: number | null;
  expires_at: string | null;
  require_approval: boolean;
  attention: string | null;
  created_by_name: string | null;
};
export type CreatedLink = { link_id: string; url: string; expires_at: string | null; max_uses: number; require_approval: boolean };

export type CreateLinkInput = {
  label: string;
  ttlDays: number;
  maxUses: number;
  requireApproval: boolean;
  reason: string;
  cohortId: string;
};

export function listFundLinks() {
  return send<{ links: FundLink[]; next_cursor: string | null }>(`${MANAGE_FUND_INVITATIONS_URL}?entity=links&limit=100`, {});
}

export function createFundLink(input: CreateLinkInput) {
  const payload: Record<string, unknown> = {
    action: "create_link",
    ttl_days: input.ttlDays,
    max_uses: input.maxUses,
    require_approval: input.requireApproval,
    reason: input.reason.trim(),
  };
  if (input.label.trim()) payload.label = input.label.trim();
  // Apagar la aprobación exige la confirmación explícita de este enlace (la pidió la interfaz antes).
  if (!input.requireApproval) payload.confirm_no_approval = true;
  if (input.cohortId) payload.cohort_id = input.cohortId;
  return postJson<CreatedLink>(MANAGE_FUND_INVITATIONS_URL, payload);
}

export function revokeFundLink(linkId: string, note?: string) {
  const payload: Record<string, unknown> = { action: "revoke_link", link_id: linkId };
  if (note?.trim()) payload.note = note.trim();
  return postJson<{ link_id: string; status: string }>(MANAGE_FUND_INVITATIONS_URL, payload);
}

/** Mensaje de un error de creación de enlace. Los de validación del servidor nombran campos técnicos: se traducen a una indicación llana. */
export function linkCreateMessage(res: InvitationResult<unknown>): string {
  if (res.code === "fund_not_ready") return "El plan de tu fondo todavía no está listo para crear enlaces. Escribe a team@cloudvalley.vc.";
  if (res.code === "validation_error" || (res.code === "invalid_request" && res.status === 400)) {
    return "Revisa la vigencia (de 1 a 90 días), los usos máximos y el motivo. Si el número de usos es alto, prueba con uno menor.";
  }
  return res.message;
}

export const LINK_STATUS_LABEL: Record<string, string> = {
  active: "Activo",
  expired: "Vencido",
  revoked: "Revocado",
  exhausted: "Sin usos disponibles",
};

export const LINK_ATTENTION_TEXT: Record<string, string> = {
  cap_reached: "Cupo lleno: una startup intentó entrar y no había cupo",
};

/** ¿Se puede escribir un entero válido dentro del rango? Devuelve el número o null. */
export function parseLinkInt(text: string, min: number, max: number): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}
