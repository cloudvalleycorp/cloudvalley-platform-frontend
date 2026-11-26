// Turnstile bajo demanda en login y canje de invitaciones (D117, fase 1). El interruptor vive en el servidor
// (platform_settings `turnstile_login_enabled`): el cliente NO lo lee ni lo guarda. Cuando está encendido y el pedido no trae un token válido,
// el servidor responde con un código que el cliente interpreta aquí; con el interruptor apagado jamás aparece el widget ni se carga el script.
//
// CONTRATO ASUMIDO (pendiente de confirmar con backend; mismos códigos que auth/register-person):
//   400 {code:"captcha_required", turnstile_site_key}  -> mostrar el widget y reenviar con `turnstile_token`
//   400 {code:"captcha_failed"}                         -> el token no valió; widget nuevo
//   503 {code:"verification_unavailable"}               -> Cloudflare no respondió o el servidor no pudo verificar
// `request-magic-link` hoy responde errores como {error: "..."}: se lee también `error` como alias de `code`.
// Un token de un solo uso viaja en el cuerpo como `turnstile_token`. Si el backend ya manda `turnstile_site_key` en otra respuesta
// (p. ej. la vista previa de la invitación), el widget puede mostrarse de entrada.

export const CAPTCHA_REQUIRED_MESSAGE = "Confirma que eres una persona para continuar.";
export const CAPTCHA_FAILED_MESSAGE = "No pudimos verificar que eres una persona. Vuelve a intentarlo.";
export const CAPTCHA_UNAVAILABLE_MESSAGE = "No pudimos verificar que eres una persona. Prueba de nuevo en unos minutos";
export const CAPTCHA_WIDGET_FAILED_MESSAGE =
  "No pudimos cargar la verificación. Revisa tu conexión o desactiva los bloqueadores y vuelve a intentarlo.";

export type CaptchaOutcome =
  | { kind: "required"; siteKey: string }
  | { kind: "failed" }
  | { kind: "unavailable" }
  | { kind: "none" };

const text = (v: unknown) => (typeof v === "string" ? v : null);

/** Interpreta una respuesta no exitosa. Cualquier otra cosa es `none`: el flujo sigue como antes. */
export function readCaptchaOutcome(status: number, body: unknown): CaptchaOutcome {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code = text(b.code) ?? text(b.error);
  if (status === 400 && code === "captcha_required") {
    const key = text(b.turnstile_site_key)?.trim();
    return key ? { kind: "required", siteKey: key } : { kind: "unavailable" };
  }
  if (status === 400 && code === "captcha_failed") return { kind: "failed" };
  if (status === 503 && code === "verification_unavailable") return { kind: "unavailable" };
  return { kind: "none" };
}
