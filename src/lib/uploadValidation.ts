// M19: validación de archivos del Data Room antes de pedir la URL firmada. El servidor valida igual (tipo por
// extensión y content type, y tamaño): esto solo evita un viaje inútil y dice el motivo en el momento.
export const ALLOWED_UPLOAD_EXTENSIONS = ["pdf", "xlsx", "xls", "csv", "docx", "pptx", "png", "jpg", "jpeg", "webp"] as const;
export const DEFAULT_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export const FILE_TYPE_MESSAGE = "Ese tipo de archivo no se puede subir. Usa PDF, Excel, CSV, Word, PowerPoint o una imagen.";
export const fileTooLargeMessage = (maxBytes: number = DEFAULT_MAX_UPLOAD_BYTES) =>
  `El archivo pesa más de ${Math.round(maxBytes / (1024 * 1024))} MB.`;
export const FILE_TOO_LARGE_MESSAGE = fileTooLargeMessage();
export const INVALID_SIZE_MESSAGE = "No pudimos leer el tamaño del archivo. Prueba con otro.";
export const OWNER_REQUIRED_MESSAGE = "Esto lo gestiona quien administra tu startup.";
export const UPLOAD_NOT_FOUND_MESSAGE = "No encontramos el archivo subido. Prueba subirlo de nuevo.";

export function validateUploadFile(file: { name: string; size: number }, maxBytes: number = DEFAULT_MAX_UPLOAD_BYTES): string | null {
  const dot = file.name.lastIndexOf(".");
  const ext = dot >= 0 ? file.name.slice(dot + 1).toLowerCase() : "";
  if (!(ALLOWED_UPLOAD_EXTENSIONS as readonly string[]).includes(ext)) return FILE_TYPE_MESSAGE;
  if (file.size > maxBytes) return fileTooLargeMessage(maxBytes);
  return null;
}

/** Mensaje claro para un código estable del servidor, o null si el código no es de subida. */
export function uploadCodeMessage(code: unknown, maxBytes?: number): string | null {
  switch (code) {
    case "file_type_not_allowed":
      return FILE_TYPE_MESSAGE;
    case "file_too_large":
      return fileTooLargeMessage(typeof maxBytes === "number" && maxBytes > 0 ? maxBytes : undefined);
    case "invalid_size":
      return INVALID_SIZE_MESSAGE;
    case "upload_not_found":
      return UPLOAD_NOT_FOUND_MESSAGE;
    case "owner_required":
      return OWNER_REQUIRED_MESSAGE;
    default:
      return null;
  }
}

/** Segundos de espera de un 429 de subida: `retry_after` del cuerpo o encabezado Retry-After; null si el servidor no lo informa. */
export function retryAfterSeconds(body: unknown, headerValue?: string | null): number | null {
  const fromBody = (body as { retry_after?: unknown } | null)?.retry_after;
  const raw = typeof fromBody === "number" ? fromBody : Number(headerValue);
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

/** 429 `upload_rate_limited`: dice cuánto esperar si el servidor lo informó. */
export function uploadRateLimitedMessage(seconds: number | null): string {
  if (seconds == null) return "Hiciste muchas subidas seguidas. Prueba de nuevo en unos minutos.";
  const n = Math.max(1, Math.ceil(seconds / 60));
  return `Hiciste muchas subidas seguidas. Prueba de nuevo en ${n} ${n === 1 ? "minuto" : "minutos"}.`;
}

/** Notas de un archivo cuya lectura el servidor negó (`file_state` de los documentos y 409 `file_inconsistent` de las planillas). */
export const FILE_INCONSISTENT_MESSAGE = "Este archivo no está disponible por ahora. Vuelve a subirlo o escríbenos a team@cloudvalley.vc.";
export const FILE_INCONSISTENT_VIEWER_MESSAGE = "Este archivo no está disponible por ahora. Avisa a la startup.";
export const FILE_UNAVAILABLE_MESSAGE = "No pudimos verificar este archivo ahora. Prueba de nuevo en unos minutos.";
/** `isOwner = false`: quien no es dueño recibe a quién avisar en vez de la instrucción de volver a subir. */
export function fileStateMessage(state: unknown, isOwner = true): string | null {
  if (state === "inconsistent") return isOwner ? FILE_INCONSISTENT_MESSAGE : FILE_INCONSISTENT_VIEWER_MESSAGE;
  if (state === "unavailable") return FILE_UNAVAILABLE_MESSAGE;
  return null;
}

export type SignedUploadHeaders = Record<string, string>;
/** Toma `upload_headers` solo si es un objeto de cadenas; se reenvían tal cual en el PUT (van firmados en la URL). */
export function parseUploadHeaders(value: unknown): SignedUploadHeaders | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0 || entries.some(([, v]) => typeof v !== "string")) return null;
  return Object.fromEntries(entries) as SignedUploadHeaders;
}
