import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/apiConfig";

// Aceptación legal (D119 y D120). Contrato real: docs/despliegue/contrato-aceptacion.md. La compuerta es de pantalla: el servidor guarda la prueba.
// Campo o endpoint ausente (backend anterior): no se muestra nada.

export const LEGAL_URL = `${API_BASE_URL}/legal`;

export type LegalMode = "off" | "published" | "required";
export type LegalKey = "terms" | "dpa";
export type LegalDoc = { version?: string | null; url?: string | null; label?: string | null };
export type LegalPending = { key: LegalKey; version: string; url: string; label: string };
export type SessionLegal = {
  mode: LegalMode;
  pending: LegalPending[];
  terms?: LegalDoc | null;
  privacy?: LegalDoc | null;
  dpa?: LegalDoc | null;
  marketing_label?: string | null;
  marketing_opt_in?: boolean | null;
};

export const DEFAULT_TERMS_URL = "https://www.cloudvalley.vc/legal-detail/terms-conditions";
export const DEFAULT_PRIVACY_URL = "https://www.cloudvalley.vc/legal-detail/privacy-policy";
export const PRIVACY_NOTICE = "Lee en la Política de privacidad qué datos tuyos tratamos, para qué, con quién los compartimos y cómo ejercer tus derechos.";
/** Leyenda obligatoria (Res. AAIP 14/2018, art. 3). Texto exacto: docs/despliegue/cumplimiento-lanzamiento.md, sección 2. No reescribir. */
export const AAIP_LEGEND =
  "LA AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales";
export const AI_NOTICE = "Estás conversando con un asistente de IA. Puede equivocarse: revisa los datos antes de decidir.";
export const LEGAL_CHANGED_MESSAGE = "El texto cambió. Revisa la nueva versión.";
export const LEGAL_SAVE_ERROR = "No pudimos guardar tu aceptación. Tus marcas siguen aquí: vuelve a intentarlo.";

const MODES: LegalMode[] = ["off", "published", "required"];

/** Lee `legal` de get-session: undefined si el campo no viene, null si el servidor no pudo leerlo o llegó con una forma inesperada. */
export function parseSessionLegal(raw: unknown): SessionLegal | null | undefined {
  if (raw === undefined) return undefined;
  const v = raw as Partial<SessionLegal> | null;
  if (!v || typeof v !== "object" || !MODES.includes(v.mode as LegalMode)) return null;
  const pending = Array.isArray(v.pending)
    ? v.pending.filter((p): p is LegalPending => !!p && (p.key === "terms" || p.key === "dpa") && typeof p.version === "string" && typeof p.label === "string")
    : [];
  return { ...(v as SessionLegal), pending };
}

export const needsLegalGate = (legal: SessionLegal | null | undefined) => !!legal && legal.mode === "required" && legal.pending.length > 0;

export type LegalLink = { label: string; url: string };

/** Enlaces a mostrar para una configuración publicada. Solo URL https; si falta la de términos o privacidad se usa la inicial. */
export function legalLinks(config: { terms?: LegalDoc | null; privacy?: LegalDoc | null; dpa?: LegalDoc | null }): LegalLink[] {
  const https = (u: string | null | undefined) => (typeof u === "string" && u.startsWith("https://") ? u : null);
  const out: LegalLink[] = [
    { label: "Términos y condiciones", url: https(config.terms?.url) ?? DEFAULT_TERMS_URL },
    { label: "Política de privacidad", url: https(config.privacy?.url) ?? DEFAULT_PRIVACY_URL },
  ];
  const dpa = https(config.dpa?.url);
  if (dpa) out.push({ label: "Acuerdo de tratamiento de datos", url: dpa });
  return out;
}

export type PublicLegal =
  | { kind: "hidden" } // modo off, backend anterior o sin respuesta utilizable: nada visible
  | { kind: "fallback" } // 503: el formulario sigue con las URL iniciales y sin enviar `legal`
  | { kind: "active"; mode: "published" | "required"; terms: LegalDoc; privacy: LegalDoc; dpa: LegalDoc | null; marketingLabel: string | null };

export async function fetchPublicLegal(): Promise<PublicLegal> {
  try {
    const res = await fetch(LEGAL_URL, { method: "GET", credentials: "omit" });
    if (res.status === 503) return { kind: "fallback" };
    if (!res.ok) return { kind: "hidden" };
    const b = (await res.json()) as Record<string, unknown> | null;
    const mode = b?.mode;
    if (mode !== "published" && mode !== "required") return { kind: "hidden" };
    return {
      kind: "active",
      mode,
      terms: (b?.terms as LegalDoc) ?? {},
      privacy: (b?.privacy as LegalDoc) ?? {},
      dpa: (b?.dpa as LegalDoc | null) ?? null,
      marketingLabel: typeof b?.marketing_label === "string" ? b.marketing_label : null,
    };
  } catch {
    return { kind: "hidden" };
  }
}

/** Configuración pública para pantallas sin sesión. Mientras carga no se muestra nada; `enabled` evita pedirla si el formulario no se va a mostrar. */
export function usePublicLegal(enabled = true, reloadKey = 0): PublicLegal {
  const [state, setState] = useState<PublicLegal>({ kind: "hidden" });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void fetchPublicLegal().then((r) => {
      if (alive && r.kind !== "hidden") setState(r);
    });
    return () => {
      alive = false;
    };
  }, [enabled, reloadKey]);
  return state;
}

export type LegalChecks = { terms: boolean; dpa: boolean; marketing: boolean };
export const EMPTY_CHECKS: LegalChecks = { terms: false, dpa: false, marketing: false };
export type FormLegalPayload = { accepted: LegalKey[]; versions: Record<string, string>; marketing?: boolean; locale: string };

/** ¿Falta una casilla obligatoria para enviar el formulario? Solo en modo `required`. */
export function formLegalMissing(legal: PublicLegal, checks: LegalChecks, withDpa: boolean): boolean {
  if (legal.kind !== "active" || legal.mode !== "required") return false;
  return !checks.terms || (withDpa && !!legal.dpa?.version && !checks.dpa);
}

/**
 * Campo aditivo `legal` de register-person, fund-invitation y accept-invite. Solo con lo que se marcó en modo `required`.
 * `withDpa`: la persona queda como dueña (invitación del fondo y enlace de registro de un fondo). `withMarketing`: solo la invitación del fondo,
 * cuyo token se envió a ese correo; en registro y código de ingreso el correo aún no está verificado y no se pide marketing.
 */
export function formLegalPayload(legal: PublicLegal, checks: LegalChecks, withDpa: boolean, withMarketing = false): FormLegalPayload | undefined {
  if (legal.kind !== "active" || legal.mode !== "required" || !checks.terms || !legal.terms.version) return undefined;
  const accepted: LegalKey[] = ["terms"];
  const versions: Record<string, string> = { terms: legal.terms.version };
  if (withDpa && checks.dpa && legal.dpa?.version) {
    accepted.push("dpa");
    versions.dpa = legal.dpa.version;
  }
  if (legal.privacy.version) versions.privacy = legal.privacy.version;
  return { accepted, versions, ...(withMarketing && legal.marketingLabel ? { marketing: checks.marketing } : {}), locale: "es" };
}

/**
 * Estado legal de un formulario de alta (D122): casillas, bloqueo del envío y respuesta a 400 `missing_required` (relee los textos, desmarca y
 * señala las casillas que faltan; el servidor no creó nada).
 */
export function useFormLegal({ enabled = true, dpa = false, marketing = false }: { enabled?: boolean; dpa?: boolean; marketing?: boolean } = {}) {
  const [reloadKey, setReloadKey] = useState(0);
  const legal = usePublicLegal(enabled, reloadKey);
  const [checks, setChecks] = useState<LegalChecks>(EMPTY_CHECKS);
  const [rejected, setRejected] = useState(false);
  return {
    legal,
    checks,
    setChecks,
    dpa,
    marketing,
    rejected,
    missing: formLegalMissing(legal, checks, dpa),
    payload: () => formLegalPayload(legal, checks, dpa, marketing),
    reload: () => setReloadKey((k) => k + 1),
    reject: () => {
      setRejected(true);
      setChecks(EMPTY_CHECKS);
      setReloadKey((k) => k + 1);
    },
  };
}
export type FormLegalState = ReturnType<typeof useFormLegal>;

export const MISSING_REQUIRED_CODE = "missing_required";
export const TERMS_REQUIRED_CODE = "terms_acceptance_required";
/** Evento de ventana: el servidor rechazó una escritura porque falta aceptar (403 `terms_acceptance_required`). */
export const TERMS_REQUIRED_EVENT = "cv:terms-required";

export type AcceptResult =
  | { ok: true; pending: LegalPending[]; marketingOptIn: boolean | null }
  | { ok: false; reason: "session" | "changed" | "inactive" | "error" };

export async function acceptLegal(body: { accepted: LegalKey[]; versions: Record<string, string>; marketing?: boolean }): Promise<AcceptResult> {
  try {
    const res = await fetch(LEGAL_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "accept", ...body, screen: "legal_gate", locale: "es" }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: unknown; code?: unknown; pending?: unknown; marketing_opt_in?: unknown } | null;
    if (res.ok && data?.ok === true) {
      return {
        ok: true,
        pending: parseSessionLegal({ mode: "required", pending: data.pending })?.pending ?? [],
        marketingOptIn: typeof data.marketing_opt_in === "boolean" ? data.marketing_opt_in : null,
      };
    }
    if (res.status === 401) return { ok: false, reason: "session" };
    if (data?.code === "terms_version_changed" || data?.code === "missing_required") return { ok: false, reason: "changed" };
    if (data?.code === "legal_not_active") return { ok: false, reason: "inactive" };
    return { ok: false, reason: "error" };
  } catch {
    return { ok: false, reason: "error" };
  }
}

/** POST /legal con sesión (sección 8 del contrato). */
async function postLegal(body: Record<string, unknown>): Promise<{ status: number; data: Record<string, unknown> | null }> {
  try {
    const res = await fetch(LEGAL_URL, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, data: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  } catch {
    return { status: 0, data: null };
  }
}

export type MarketingResult = { ok: true; marketingOptIn: boolean | null } | { ok: false; reason: "session" | "inactive" | "error" };

/** Dar o retirar el consentimiento de marketing desde la cuenta. */
export async function setMarketing(marketing: boolean): Promise<MarketingResult> {
  const { status, data } = await postLegal({ action: "set_marketing", marketing, screen: "account" });
  if (status === 200 && data?.ok === true) return { ok: true, marketingOptIn: typeof data.marketing_opt_in === "boolean" ? data.marketing_opt_in : null };
  if (status === 401) return { ok: false, reason: "session" };
  if (data?.code === "legal_not_active") return { ok: false, reason: "inactive" };
  return { ok: false, reason: "error" };
}

export type RejectResult = { ok: true } | { ok: false; reason: "session" | "not_allowed" | "error" };

/** "No acepto la invitación": solo cuentas sin startup ni fondo; `suppress` agrega el correo a la lista de no volver a escribir. */
export async function rejectInvitation(suppress: boolean): Promise<RejectResult> {
  const { status, data } = await postLegal({ action: "reject", suppress, screen: "legal_gate" });
  if (status === 200 && data?.ok === true) return { ok: true };
  if (status === 401) return { ok: false, reason: "session" };
  if (data?.code === "reject_not_allowed") return { ok: false, reason: "not_allowed" };
  return { ok: false, reason: "error" };
}
