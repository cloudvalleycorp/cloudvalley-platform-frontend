import { API_BASE_URL } from "@/lib/apiConfig";
import { STORAGE_CHECK_FAILED_MESSAGE, storageLimitMessage } from "@/lib/storageLimits";
import { DEFAULT_MAX_UPLOAD_BYTES, fileTooLargeMessage, uploadCodeMessage, parseUploadHeaders, retryAfterSeconds, uploadRateLimitedMessage } from "@/lib/uploadValidation";
import { REQUEST_WORKBOOK_UPLOAD_URL, DELETE_WORKBOOK_UPLOAD_URL, CSV_CONTENT_TYPE, EXCEL_CONTENT_TYPE } from "@/lib/sheetsIntegration";
import { PREMIUM_LOCKED_MESSAGE } from "@/lib/features";

export const READ_WORKBOOK_URL = `${API_BASE_URL}/read-workbook`;

export type RegionKind = "table" | "grid" | "scalar" | "notes";
export type ManualRegionKind = "table" | "grid" | "scalar";
export type PeriodScenario = "actual" | "budget" | "forecast";

export type RegionConcern = { code: string; message: string; severity: "review" | "info" };
export type PeriodHeader = { label: string; period: string | null; scenario: PeriodScenario | null };

export type WorkbookRegion = {
  region_id: string;
  kind: RegionKind;
  source: "auto" | "manual";
  range: { a1: string; first_row?: number; [k: string]: unknown };
  confidence: number;
  confidence_basis: string;
  needs_confirmation: boolean;
  concerns: RegionConcern[];
  period_axis?: "columns" | "rows";
  period_headers?: PeriodHeader[];
};

export type WorkbookSheet = {
  name: string;
  state: string;
  dimensions?: { a1?: string; rows?: number; cols?: number };
  conventions?: Record<string, unknown>;
  warnings: string[];
  regions: WorkbookRegion[];
};

export type ReadWorkbookResponse = {
  workbook_id: string;
  content_hash: string;
  cached: boolean;
  file_name: string;
  file_format: string;
  warnings: string[];
  totals: { regions: number; regions_needing_confirmation: number; cells: number; cells_in_regions: number };
  sheets: WorkbookSheet[];
};

export type ManualRegion = {
  sheet: string;
  range: string;
  kind: ManualRegionKind;
  header_row?: number;
  period_axis?: "columns" | "rows";
  year?: number;
};

export type WorkbookLocale = "es-AR" | "en-US";

export type ReadWorkbookSource =
  | { upload_id: string }
  | { account_id: string; spreadsheet_id: string; source: "sheet" };

export type ReadWorkbookRequest = {
  company_id: string;
  locale?: WorkbookLocale;
  manual_regions?: ManualRegion[];
  force?: boolean;
} & ReadWorkbookSource;

export type ReadWorkbookErrorCode =
  | "invalid_request"
  | "forbidden"
  | "not_found"
  | "not_uploaded"
  | "too_large"
  | "unreadable_file"
  | "file_type_not_allowed"
  | "file_too_large"
  | "storage_limit_reached"
  | "documents_limit_reached"
  | "workbooks_limit_reached"
  | "storage_check_failed"
  | "invalid_size"
  | "upload_rate_limited"
  | "ai_feature_locked"
  | "feature_check_failed"
  | "network"
  | "unknown";

export class ReadWorkbookError extends Error {
  code: ReadWorkbookErrorCode;
  retryable: boolean;
  constructor(code: ReadWorkbookErrorCode, message: string, retryable: boolean) {
    super(message);
    this.name = "ReadWorkbookError";
    this.code = code;
    this.retryable = retryable;
  }
}

// Textos al usuario por tipo de fallo: qué pasó y qué hacer, sin jerga.
export function readWorkbookErrorFor(status: number, serverMessage?: string | null, serverCode?: string | null): ReadWorkbookError {
  // Premium (D71): no es "solo el dueño": la startup no tiene el plan. Y no poder verificarlo se puede reintentar.
  if (serverCode === "ai_feature_locked") return new ReadWorkbookError("ai_feature_locked", PREMIUM_LOCKED_MESSAGE, false);
  if (serverCode === "feature_check_failed") {
    return new ReadWorkbookError("feature_check_failed", "No pudimos verificar tu plan en este momento. Prueba de nuevo en unos minutos.", true);
  }
  switch (status) {
    case 400:
      return new ReadWorkbookError("invalid_request", serverMessage || "Los datos del pedido no son válidos. Revisa el rango marcado y prueba de nuevo.", false);
    case 403:
      return new ReadWorkbookError("forbidden", "Solo el dueño de la startup puede conectar planillas.", false);
    case 404:
      return new ReadWorkbookError("not_found", "No encontramos el archivo subido. Súbelo de nuevo.", false);
    case 409:
      return new ReadWorkbookError("not_uploaded", "El archivo todavía no terminó de subirse. Espera un momento y prueba de nuevo.", true);
    case 413:
      return new ReadWorkbookError("too_large", "El libro es demasiado grande (más de 60 MB o 3 millones de celdas). Divídelo en archivos más chicos.", false);
    case 422:
      return new ReadWorkbookError("unreadable_file", "No pudimos leer el archivo. Puede estar dañado o protegido con contraseña. Guárdalo de nuevo como .xlsx sin contraseña y súbelo otra vez.", false);
    default:
      return new ReadWorkbookError("unknown", "No pudimos leer la planilla. Prueba de nuevo en un minuto.", true);
  }
}

export async function readWorkbook(req: ReadWorkbookRequest, signal?: AbortSignal): Promise<ReadWorkbookResponse> {
  let res: Response;
  try {
    res = await fetch(READ_WORKBOOK_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ReadWorkbookError("network", "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo.", true);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: unknown; code?: unknown } | null;
    throw readWorkbookErrorFor(res.status, typeof body?.message === "string" ? body.message : null, typeof body?.code === "string" ? body.code : null);
  }
  return (await res.json()) as ReadWorkbookResponse;
}

// Regiones que el usuario tiene que mirar antes de seguir. Nunca se dan por
// buenas en silencio.
export function regionsNeedingConfirmation(wb: ReadWorkbookResponse): { sheet: string; region: WorkbookRegion }[] {
  return wb.sheets.flatMap((s) => s.regions.filter((r) => r.needs_confirmation).map((region) => ({ sheet: s.name, region })));
}

export function contentTypeFor(fileName: string, mime: string): string | null {
  const name = fileName.toLowerCase();
  if (mime === CSV_CONTENT_TYPE || name.endsWith(".csv")) return CSV_CONTENT_TYPE;
  if (mime === EXCEL_CONTENT_TYPE || name.endsWith(".xlsx")) return EXCEL_CONTENT_TYPE;
  return null;
}

// Sube el archivo y devuelve el upload_id. read-workbook no necesita
// confirm-workbook-upload previo: alcanza con que el archivo esté subido.
export async function uploadWorkbookFile(companyId: string, file: File, signal?: AbortSignal): Promise<string> {
  const contentType = contentTypeFor(file.name, file.type);
  if (!contentType) throw new ReadWorkbookError("unreadable_file", "Por ahora leemos archivos .xlsx o .csv. Guarda tu planilla en uno de esos formatos y súbela de nuevo.", false);
  // El servidor valida igual (extensión, tipo y tamaño); acá se evita el viaje inútil con el tope por defecto.
  if (file.size > DEFAULT_MAX_UPLOAD_BYTES) throw new ReadWorkbookError("file_too_large", fileTooLargeMessage(), false);
  const requestUpload = () =>
    fetch(REQUEST_WORKBOOK_UPLOAD_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company_id: companyId, file_name: file.name, content_type: contentType, size_bytes: file.size, supports_upload_headers: true }),
      signal,
    });
  const failFromResponse = async (res: Response): Promise<never> => {
    const body = (await res.json().catch(() => null)) as { message?: unknown; code?: unknown; max_bytes?: unknown; limit?: unknown; retry_after?: unknown } | null;
    // Demasiadas subidas (429): dice cuánto esperar y el archivo elegido sigue en pantalla.
    if (res.status === 429 && body?.code === "upload_rate_limited") {
      throw new ReadWorkbookError("upload_rate_limited", uploadRateLimitedMessage(retryAfterSeconds(body, res.headers.get("Retry-After"))), false);
    }
    // Límites del plan (409 y 413): mismo texto que el Data Room. El archivo elegido sigue en pantalla para reintentar o cambiarlo.
    const limitMsg = storageLimitMessage(body);
    if (limitMsg && (body?.code === "storage_limit_reached" || body?.code === "documents_limit_reached" || body?.code === "workbooks_limit_reached" || body?.code === "file_too_large")) {
      throw new ReadWorkbookError(body.code, limitMsg, false);
    }
    if (body?.code === "storage_check_failed") throw new ReadWorkbookError("storage_check_failed", STORAGE_CHECK_FAILED_MESSAGE, true);
    // Códigos de subida (F-13): tipo no permitido, archivo demasiado grande (con el tope que informa el servidor) y tamaño inválido.
    const code = body?.code;
    if (code === "file_type_not_allowed" || code === "file_too_large" || code === "invalid_size") {
      const maxBytes = typeof body?.max_bytes === "number" ? body.max_bytes : undefined;
      throw new ReadWorkbookError(code, uploadCodeMessage(code, maxBytes) ?? "No pudimos subir el archivo. Prueba con otro.", false);
    }
    throw readWorkbookErrorFor(res.status, typeof body?.message === "string" ? body.message : null, typeof body?.code === "string" ? body.code : null);
  };
  type Target = { upload_id: string; upload_url: string; upload_headers?: unknown };
  const getTarget = async (): Promise<Target> => {
    const res = await requestUpload();
    if (!res.ok) return failFromResponse(res);
    return (await res.json()) as Target;
  };
  // upload_headers (si vienen) se reenvían tal cual: van firmados en la URL. Sin ellos se sube como antes.
  const put = async (t: Target): Promise<Response> => {
    const signed = parseUploadHeaders(t.upload_headers);
    try {
      return await fetch(t.upload_url, { method: "PUT", headers: { "Content-Type": contentType, ...(signed ?? {}) }, body: file, signal });
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") throw err;
      // Error de red: lo más probable es que el navegador bloqueara la preflight CORS contra el bucket.
      console.warn("La subida al almacenamiento falló antes de recibir respuesta (posible bloqueo CORS del bucket)", err);
      throw new ReadWorkbookError("network", "No se pudo subir el archivo. Prueba de nuevo.", true);
    }
  };
  let target = await getTarget();
  let putRes = await put(target);
  if (putRes.status === 412) {
    // Objeto de un solo uso o precondición: una sola URL nueva y un solo reintento.
    target = await getTarget();
    putRes = await put(target);
  }
  if (!putRes.ok) throw new ReadWorkbookError("network", "No se pudo subir el archivo. Prueba de nuevo.", true);
  return target.upload_id;
}

export async function deleteWorkbookUpload(companyId: string, uploadId: string): Promise<void> {
  await fetch(DELETE_WORKBOOK_UPLOAD_URL, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ company_id: companyId, upload_id: uploadId }),
  }).catch(() => undefined);
}

// ---- Estado explícito del ingreso (idle -> ... -> review_required) ----

export type IngestStatus = "idle" | "uploading" | "reading" | "review_required" | "error";

export type IngestState = {
  status: IngestStatus;
  // Identifica la corrida vigente: una respuesta con otro id se descarta.
  runId: number;
  fileName: string | null;
  uploadId: string | null;
  result: ReadWorkbookResponse | null;
  error: ReadWorkbookError | null;
};

export type IngestAction =
  | { type: "start_upload"; runId: number; fileName: string }
  | { type: "start_read"; runId: number; uploadId: string }
  | { type: "success"; runId: number; result: ReadWorkbookResponse }
  | { type: "failure"; runId: number; error: ReadWorkbookError }
  | { type: "reset" };

export const initialIngestState: IngestState = {
  status: "idle",
  runId: 0,
  fileName: null,
  uploadId: null,
  result: null,
  error: null,
};

export function ingestReducer(state: IngestState, action: IngestAction): IngestState {
  switch (action.type) {
    case "start_upload":
      return { ...initialIngestState, status: "uploading", runId: action.runId, fileName: action.fileName };
    case "start_read":
      if (action.runId !== state.runId) return state;
      return { ...state, status: "reading", uploadId: action.uploadId, error: null };
    case "success":
      if (action.runId !== state.runId) return state;
      return { ...state, status: "review_required", result: action.result, error: null };
    case "failure":
      if (action.runId !== state.runId) return state;
      return { ...state, status: "error", error: action.error };
    case "reset":
      return { ...initialIngestState, runId: state.runId + 1 };
  }
}

// Mientras sube o lee no se puede continuar ni se muestran resultados parciales.
export function ingestBusy(state: IngestState): boolean {
  return state.status === "uploading" || state.status === "reading";
}

// Solo se puede continuar con una lectura terminada y sin regiones pendientes
// de confirmar.
export function canContinue(state: IngestState, confirmedRegionIds: ReadonlySet<string>): boolean {
  if (state.status !== "review_required" || !state.result) return false;
  return regionsNeedingConfirmation(state.result).every(({ region }) => confirmedRegionIds.has(region.region_id));
}
