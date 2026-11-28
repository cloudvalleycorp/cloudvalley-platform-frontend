import type { FormLegalPayload } from "@/lib/legal";
import { API_BASE_URL } from "@/lib/apiConfig";

// Registro por enlace opaco (spec mvp-planes-seats-y-cobros 6.1 y 6.2). Contrato real: auth/register-person (solo POST, solo desde
// https://platform.cloudvalley.vc). El token del enlace viaja en el CUERPO (`link_token`), nunca en la URL ni en la query.
//   preview:  {action:"preview", link_token} -> 200 {ui:"startup"|"fund", offer, turnstile_site_key} | 404 link_unavailable (uniforme)
//   register: {action:"register", link_token, email, turnstile_token, startup_name?} -> 200 {message} GENÉRICO (con o sin cuenta, con o sin
//             correo enviado) | 400 invalid_email | 400 invalid_name | 400 captcha_failed | 503 verification_unavailable | 503 temporarily_unavailable
// El rol y el tipo los decide el servidor desde el registro del enlace: este cliente jamás manda ni lee `role`, `kind` ni `signup_kind`.

export const REGISTER_PERSON_URL = `${API_BASE_URL}/register-person`;

export type RegisterUi = "startup" | "fund";
export type RegisterPreview = { ui: RegisterUi; offer: string; turnstile_site_key: string; /** D122: casillas que el alta exige (solo en modo required). */ legal_required?: string[] };

export type RegisterResult<T> = { ok: boolean; status: number; code: string | null; data: T | null };

/** Forma del token: `secrets.token_urlsafe(32)` (43 caracteres). El servidor acepta hasta 200; aquí se descarta lo que no puede ser un token. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,200}$/;
export const isLinkTokenShape = (value: string | null | undefined): value is string => typeof value === "string" && TOKEN_SHAPE.test(value);

async function post<T>(payload: Record<string, unknown>): Promise<RegisterResult<T>> {
  try {
    const res = await fetch(REGISTER_PERSON_URL, {
      method: "POST",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const code = typeof body?.code === "string" ? body.code : null;
    return { ok: res.ok, status: res.status, code, data: res.ok ? (body as T) : null };
  } catch {
    // No se propaga el error original: no debe arrastrar el pedido (token) a logs ni a la interfaz.
    return { ok: false, status: 0, code: null, data: null };
  }
}

export function previewRegisterLink(linkToken: string) {
  return post<RegisterPreview>({ action: "preview", link_token: linkToken });
}

export function registerPerson(input: { linkToken: string; email: string; turnstileToken: string; startupName?: string; legal?: FormLegalPayload }) {
  const payload: Record<string, unknown> = {
    action: "register",
    link_token: input.linkToken,
    email: input.email.trim(),
    turnstile_token: input.turnstileToken,
  };
  if (input.startupName && input.startupName.trim()) payload.startup_name = input.startupName.trim();
  if (input.legal) payload.legal = input.legal;
  return post<{ message: string }>(payload);
}

/** Vista previa válida solo si trae un tipo conocido y una clave del sitio. Cualquier otra cosa se trata como enlace no disponible. */
export function validRegisterPreview(data: RegisterPreview | null): data is RegisterPreview {
  return !!data && (data.ui === "startup" || data.ui === "fund") && typeof data.turnstile_site_key === "string" && data.turnstile_site_key.trim() !== "";
}
