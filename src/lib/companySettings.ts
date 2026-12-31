import { redirectToLogin } from "@/lib/navigation";
// Configuración regional por startup: cómo se escriben los números y en qué
// huso horario se leen las fechas. Contrato del backend (get/set-company-settings):
// sin documento guardado viene configured=false y ambos valores en null, no
// hay un valor por defecto escondido. Los campos ausentes en el POST no se tocan.
import { API_BASE_URL } from "@/lib/apiConfig";
import { TERMS_REQUIRED_CODE } from "@/lib/legal";
import { PLAN_READ_ONLY_CODE } from "@/lib/readOnly";

export const GET_COMPANY_SETTINGS_URL = `${API_BASE_URL}/get-company-settings`;
export const SET_COMPANY_SETTINGS_URL = `${API_BASE_URL}/set-company-settings`;

export type NumberFormat = "es" | "en";

export type CompanySettings = {
  configured: boolean;
  number_format: NumberFormat | null;
  timezone: string | null;
  // Moneda base de la startup (D75): se propone al cargar valores de dinero. null = todavía sin elegir.
  base_currency: string | null;
  // Datos que faltan, del servidor: se pide configuración con missing.length > 0 (configured es true con que haya uno solo).
  missing: string[];
};

export class CompanySettingsError extends Error {
  status: number | null;
  field?: string;
  // Código del servidor en un 403 (p. ej. "plan_read_only"): distingue "no eres el dueño" de "tu startup está en solo lectura".
  code?: string;
  constructor(message: string, status: number | null, field?: string, code?: string) {
    super(message);
    this.name = "CompanySettingsError";
    this.status = status;
    this.field = field;
    this.code = code;
  }
}

export const PLAN_READ_ONLY_MESSAGE = "Tu startup está en solo lectura.";

export const OWNER_ONLY_MESSAGE = "Solo el dueño de la startup puede cambiar esta configuración.";
export const SAVE_FAILED_MESSAGE = "No pudimos guardar la configuración. Prueba de nuevo.";

export type SaveFailure = { msg: string | null; code?: string };

/**
 * Mensaje de un guardado fallido, UNO para todas las pantallas. `msg` null = sin alerta (la puerta global de
 * términos ya lo explica). Con `plan_read_only` conserva el code: quien tiene la explicación de solo lectura a la
 * vista descarta el mensaje al renderizar. Otro 403 es, para el dueño, un tema de permisos.
 */
export function saveFailure(err: unknown): SaveFailure {
  const e = err as { status?: number | null; field?: string; code?: string; message?: string } | null;
  if (e?.status === 403) {
    if (e.code === TERMS_REQUIRED_CODE) return { msg: null, code: e.code };
    if (e.code === PLAN_READ_ONLY_CODE) return { msg: PLAN_READ_ONLY_MESSAGE, code: e.code };
    return { msg: OWNER_ONLY_MESSAGE, code: e.code };
  }
  if (e?.status === 400) {
    if (e.field === "timezone") return { msg: "El huso horario no es válido. Elígelo de la lista." };
    // Mensaje propio por campo: nunca el texto del error tal cual llegó.
    return { msg: invalidMessage(e.field) };
  }
  if (e?.status === 401) return { msg: "Tu sesión terminó. Inicia sesión de nuevo." };
  return { msg: SAVE_FAILED_MESSAGE };
}

const NETWORK_MESSAGE = "No pudimos conectar con CloudValley. Revisa tu conexión y prueba de nuevo.";

export function invalidMessage(field?: string): string {
  if (field === "number_format") return "El formato de números no es válido.";
  if (field === "timezone") return "El huso horario no es válido.";
  if (field === "base_currency") return "La moneda base no es válida.";
  return "Algún valor de la configuración no es válido. Revísalo y prueba de nuevo.";
}

// Tiempo máximo de la lectura: con una conexión colgada, el skeleton no debe quedar esperando sin fin.
// Se trata como un error de red (status null). Solo se aplica a leer: abortar un guardado podría
// dejar al usuario sin saber si se escribió.
export const GET_COMPANY_SETTINGS_TIMEOUT_MS = 8000;
const TIMEOUT_MESSAGE = "CloudValley tardó demasiado en responder. Revisa tu conexión y prueba de nuevo.";

async function request(
  url: string,
  init: RequestInit,
  forbiddenMessage: string,
  fallback: string,
  timeoutMs?: number,
): Promise<CompanySettings> {
  if (!timeoutMs) return handle(url, init, forbiddenMessage, fallback, () => false);
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await handle(url, { ...init, signal: controller.signal }, forbiddenMessage, fallback, () => timedOut);
  } finally {
    clearTimeout(timer);
  }
}

async function handle(
  url: string,
  init: RequestInit,
  forbiddenMessage: string,
  fallback: string,
  hasTimedOut: () => boolean,
): Promise<CompanySettings> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, credentials: "include" });
  } catch {
    throw new CompanySettingsError(hasTimedOut() ? TIMEOUT_MESSAGE : NETWORK_MESSAGE, null);
  }
  if (res.status === 401) {
    redirectToLogin();
    throw new CompanySettingsError("Tu sesión terminó. Inicia sesión de nuevo.", 401);
  }
  if (res.status === 403) {
    let code: string | undefined;
    try {
      const body = await res.json();
      if (typeof body?.code === "string") code = body.code;
    } catch {
      // cuerpo ilegible: es un 403 de permisos
    }
    if (code === PLAN_READ_ONLY_CODE) throw new CompanySettingsError(PLAN_READ_ONLY_MESSAGE, 403, undefined, code);
    throw new CompanySettingsError(forbiddenMessage, 403, undefined, code);
  }
  if (res.status === 400) {
    let field: string | undefined;
    try {
      const body = await res.json();
      if (typeof body?.field === "string") field = body.field;
    } catch {
      // cuerpo ilegible: mensaje genérico
    }
    throw new CompanySettingsError(invalidMessage(field), 400, field);
  }
  if (!res.ok) throw new CompanySettingsError(fallback, res.status);
  let data;
  try {
    data = await res.json();
  } catch {
    throw new CompanySettingsError(hasTimedOut() ? TIMEOUT_MESSAGE : fallback, hasTimedOut() ? null : res.status);
  }
  return {
    configured: data?.configured === true,
    number_format: data?.number_format === "es" || data?.number_format === "en" ? data.number_format : null,
    timezone: typeof data?.timezone === "string" && data.timezone ? data.timezone : null,
    base_currency: typeof data?.base_currency === "string" && data.base_currency ? data.base_currency : null,
    missing: Array.isArray(data?.missing) ? data.missing.filter((m: unknown): m is string => typeof m === "string") : [],
  };
}

export function getCompanySettings(companyId: string): Promise<CompanySettings> {
  return request(
    `${GET_COMPANY_SETTINGS_URL}?company_id=${encodeURIComponent(companyId)}`,
    {},
    "No tienes permiso para ver la configuración de esta startup.",
    "No pudimos cargar la configuración. Prueba de nuevo en un momento.",
    GET_COMPANY_SETTINGS_TIMEOUT_MS,
  );
}

export function saveCompanySettings(
  companyId: string,
  patch: Partial<Pick<CompanySettings, "number_format" | "timezone" | "base_currency">>,
): Promise<CompanySettings> {
  return request(
    SET_COMPANY_SETTINGS_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company_id: companyId, ...patch }),
    },
    OWNER_ONLY_MESSAGE,
    "No pudimos guardar la configuración. Prueba de nuevo en un momento.",
  );
}
