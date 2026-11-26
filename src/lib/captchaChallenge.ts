import { API_BASE_URL } from "@/lib/apiConfig";

// Turnstile bajo demanda en login y en el canje con código (accept-invite) (D117, fase 1). El interruptor vive en el servidor
// (platform_settings/turnstile); el cliente solo lo lee y no lo guarda. Contrato real (backend d930bb3, gateway/auth-openapi.yaml):
//   GET  /request-magic-link  -> 200 {login_required, accept_invite_required, site_key|null} (público, sin sesión, caché 30 s) | 503 temporarily_unavailable
//   POST /request-magic-link  {email, turnstile_token?}               action de Turnstile `login`
//   POST /accept-invite       {email, join_code, turnstile_token?}    action de Turnstile `accept_invite`
//        con el interruptor encendido: 400 {code:"captcha_failed"} (sin token o token malo) | 503 {code:"verification_unavailable"} (Cloudflare caído)
// Apagado (por defecto) no se carga el script de Cloudflare, no se muestra widget y los envíos no cambian. /invitacion-fondo (fund-invitation) no usa Turnstile.

export const CAPTCHA_CONFIG_URL = `${API_BASE_URL}/request-magic-link`;

export const CAPTCHA_REQUIRED_MESSAGE = "Confirma que eres una persona para continuar.";
export const CAPTCHA_FAILED_MESSAGE = "No pudimos verificar que eres una persona. Vuelve a intentarlo.";
export const CAPTCHA_UNAVAILABLE_MESSAGE = "No pudimos verificar que eres una persona. Prueba de nuevo en unos minutos";
export const CAPTCHA_WIDGET_FAILED_MESSAGE =
  "No pudimos cargar la verificación. Revisa tu conexión o desactiva los bloqueadores y vuelve a intentarlo.";

export type CaptchaFlow = "login" | "accept_invite";
export type CaptchaConfig = { login: boolean; acceptInvite: boolean; siteKey: string | null };
export type CaptchaOutcome = { kind: "failed" } | { kind: "unavailable" } | { kind: "none" };

/** Lee el interruptor público. Cualquier falla (red, 503, forma inesperada) devuelve null: el flujo no se bloquea, el servidor sigue siendo quien exige. */
export async function loadCaptchaConfig(): Promise<CaptchaConfig | null> {
  try {
    const res = await fetch(CAPTCHA_CONFIG_URL, { method: "GET", credentials: "omit" });
    if (!res.ok) return null;
    const b = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || typeof b.login_required !== "boolean" || typeof b.accept_invite_required !== "boolean") return null;
    const key = typeof b.site_key === "string" && b.site_key.trim() ? b.site_key.trim() : null;
    return { login: b.login_required, acceptInvite: b.accept_invite_required, siteKey: key };
  } catch {
    return null;
  }
}

/** Clave del sitio a usar para el flujo, solo si el servidor lo exige. */
export function siteKeyFor(config: CaptchaConfig | null, flow: CaptchaFlow): string | null {
  if (!config || !config.siteKey) return null;
  return (flow === "login" ? config.login : config.acceptInvite) ? config.siteKey : null;
}

/** Interpreta una respuesta no exitosa del POST. Cualquier otra cosa es `none`: el flujo sigue como antes. */
export function readCaptchaOutcome(status: number, body: unknown): CaptchaOutcome {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code = typeof b.code === "string" ? b.code : null;
  if (status === 400 && code === "captcha_failed") return { kind: "failed" };
  if (status === 503 && code === "verification_unavailable") return { kind: "unavailable" };
  return { kind: "none" };
}
