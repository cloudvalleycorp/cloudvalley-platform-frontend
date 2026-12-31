// Huella de identidad de la sesión y limpieza de lo que pertenece a la persona.
// Sirve para detectar que otra pestaña inició sesión con otra persona (la cookie es compartida)
// y no seguir mostrando lo de la anterior.
import { clearInviteParams } from "@/hooks/useInviteParams";
import { MEMBERSHIP_INTENT_KEY, forgetPendingMembership } from "@/lib/membership";
import { NEXT_KEY } from "@/lib/navigation";

/** Borrador del panel del Asistente (sessionStorage). Lo escribe la persona: es suyo. */
export const ASSISTANT_DRAFT_KEY = "cv.assistant.draft";
/** Marca con la hora de la última navegación por cambio de identidad (anti-bucle). */
export const IDENTITY_CHANGE_MARK_KEY = "cv_identity_change_at";
/** Ventana en la que no se vuelve a navegar por un cambio de identidad. */
export const IDENTITY_CHANGE_WINDOW_MS = 10_000;

export type SessionIdentity = {
  user_id: string | null;
  role: string | null;
  company_id: string | null;
  fund_id: string | null;
  is_owner: boolean | null;
};

const IDENTITY_KEYS: (keyof SessionIdentity)[] = ["user_id", "role", "company_id", "fund_id", "is_owner"];

type IdentitySource = Partial<Record<keyof SessionIdentity, unknown>>;

/** Huella de una respuesta de get-session: un campo ausente cuenta como null. */
export function computeIdentity(data: IdentitySource): SessionIdentity {
  return {
    user_id: (data.user_id as string | undefined) ?? null,
    role: (data.role as string | undefined) ?? null,
    company_id: (data.company_id as string | undefined) ?? null,
    fund_id: (data.fund_id as string | undefined) ?? null,
    is_owner: (data.is_owner as boolean | undefined) ?? null,
  };
}

/**
 * true si la respuesta describe a otra identidad que la de memoria.
 * Con `partial` (vista corta de refresh-session) solo se comparan los campos que la respuesta trae.
 */
export function identityChanged(current: SessionIdentity, data: IdentitySource, partial = false): boolean {
  const next = computeIdentity(data);
  return IDENTITY_KEYS.some((key) => {
    if (partial && data[key] === undefined) return false;
    return current[key] !== next[key];
  });
}

/**
 * true si la respuesta es de otra persona (otro user_id). Lo usa refreshSession, que la propia persona dispara desde esta pestaña:
 * ahí un cambio de organización o de rol es efecto legítimo de sus acciones (crear startup, aceptar invitación, traspasar dueño).
 * Un campo ausente en la vista corta no cuenta.
 */
export function personChanged(current: SessionIdentity, data: IdentitySource, partial = false): boolean {
  if (partial && data.user_id === undefined) return false;
  return current.user_id !== computeIdentity(data).user_id;
}

/** Actualiza la huella en memoria con los campos que trae una vista corta. */
export function mergeIdentity(current: SessionIdentity, data: IdentitySource): SessionIdentity {
  const next = { ...current };
  for (const key of IDENTITY_KEYS) {
    if (data[key] !== undefined) (next as Record<string, unknown>)[key] = computeIdentity(data)[key];
  }
  return next;
}

/** Limpia el almacenamiento ligado a la persona. Las preferencias de interfaz por organización no se tocan. */
export function clearPersonStorage(): void {
  clearInviteParams();
  forgetPendingMembership();
  try {
    sessionStorage.removeItem(ASSISTANT_DRAFT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
  } catch {
    // sin sessionStorage no hay nada que limpiar
  }
  try {
    // Lleva el código de unión y se auto-envía a quien monte la pantalla sin organización: no debe pasar a otra persona.
    localStorage.removeItem(MEMBERSHIP_INTENT_KEY);
  } catch {
    // sin localStorage no hay nada que limpiar
  }
}

/** Milisegundos que faltan para que venza la ventana anti-bucle (0 sin marca o ya vencida). */
export function identityWindowRemainingMs(now: number = Date.now()): number {
  try {
    const at = Number(sessionStorage.getItem(IDENTITY_CHANGE_MARK_KEY));
    if (!Number.isFinite(at) || at <= 0) return 0;
    return Math.max(0, IDENTITY_CHANGE_WINDOW_MS - (now - at));
  } catch {
    return 0;
  }
}

/** true si ya hubo una navegación por cambio de identidad dentro de la ventana; si no, deja la marca y devuelve false. */
export function shouldSkipIdentityNavigation(now: number = Date.now()): boolean {
  try {
    const at = Number(sessionStorage.getItem(IDENTITY_CHANGE_MARK_KEY));
    if (Number.isFinite(at) && at > 0 && now - at < IDENTITY_CHANGE_WINDOW_MS) return true;
    sessionStorage.setItem(IDENTITY_CHANGE_MARK_KEY, String(now));
  } catch {
    // sin sessionStorage no hay marca: se navega
  }
  return false;
}
