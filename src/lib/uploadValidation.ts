// M19: validación de archivos del Data Room antes de pedir la URL firmada. El servidor valida igual (tipo por
// extensión y content type, y tamaño): esto solo evita un viaje inútil y dice el motivo en el momento.
export const ALLOWED_UPLOAD_EXTENSIONS = ["pdf", "xlsx", "xls", "csv", "docx", "pptx", "png", "jpg", "jpeg", "webp"] as const;
export const DEFAULT_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export const FILE_TYPE_MESSAGE = "Ese tipo de archivo no se puede subir. Usá PDF, Excel, CSV, Word, PowerPoint o una imagen.";
export const fileTooLargeMessage = (maxBytes: number = DEFAULT_MAX_UPLOAD_BYTES) =>
  `El archivo pesa más de ${Math.round(maxBytes / (1024 * 1024))} MB.`;
export const FILE_TOO_LARGE_MESSAGE = fileTooLargeMessage();
export const INVALID_SIZE_MESSAGE = "No pudimos leer el tamaño del archivo. Probá con otro.";
export const OWNER_REQUIRED_MESSAGE = "Esto lo gestiona quien administra tu startup.";
export const UPLOAD_NOT_FOUND_MESSAGE = "No encontramos el archivo subido. Probá subirlo de nuevo.";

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
