import { API_BASE_URL } from "@/lib/apiConfig";

export const UPSERT_FINANCIAL_METRIC_DEFINITION_URL = `${API_BASE_URL}/upsert-metric-definition`;
export const DELETE_FINANCIAL_METRIC_DEFINITION_URL = `${API_BASE_URL}/delete-metric-definition`;
export const CREATE_FINANCIAL_REPORT_URL = `${API_BASE_URL}/create-financial-report`;
export const LIST_FINANCIAL_REPORTS_URL = `${API_BASE_URL}/list-financial-reports`;
export const GET_FINANCIAL_REPORT_URL = `${API_BASE_URL}/get-financial-report`;
export const UPDATE_FINANCIAL_REPORT_URL = `${API_BASE_URL}/update-financial-report`;
export const DELETE_FINANCIAL_REPORT_URL = `${API_BASE_URL}/delete-financial-report`;
export const SHARE_FINANCIAL_REPORT_URL = `${API_BASE_URL}/share-financial-report`;
export const UNSHARE_FINANCIAL_REPORT_URL = `${API_BASE_URL}/unshare-financial-report`;
export const LIST_FINANCIAL_REPORT_SHARES_URL = `${API_BASE_URL}/list-financial-report-shares`;
export const LIST_SHARED_FINANCIAL_REPORTS_URL = `${API_BASE_URL}/list-shared-financial-reports`;
// Contrato 2026-09-11 — exportar a PDF y analítica real de lectura (esta
// reemplaza el toggle manual "Marcar revisado": el estado "revisado" de
// list-reporting-status ahora se calcula solo del lado backend a partir de
// estos eventos, >=80% scroll y >=30s activos).
export const EXPORT_REPORT_PDF_URL = `${API_BASE_URL}/export-report-pdf`;
// Contrato 2026-10 (versiones): publica un snapshot inmutable del borrador.
export const PUBLISH_FINANCIAL_REPORT_URL = `${API_BASE_URL}/publish-financial-report`;
export const TRACK_REPORT_VIEW_EVENT_URL = `${API_BASE_URL}/track-report-view-event`;
export const LIST_REPORT_ANALYTICS_URL = `${API_BASE_URL}/list-report-analytics`;

// Contrato 2026-10 (lista del fondo): el período y la versión publicada que ve
// el fondo. published_version es null si el reporte nunca se publicó.
export type SharedReportSummary = {
  report_id: string;
  name: string;
  period: string | null;
  published_version: number | null;
  published_at: string | null;
  // D55 (aditivos, pueden faltar contra un backend viejo): el modo se lee del share, no se infiere.
  mode?: ShareMode;
  data_updated_at?: string | null;
};

// D55: "live" = Con datos actualizados, "fixed" = Como lo enviaste. Son nombres de la API; la interfaz usa SHARE_MODE_LABEL.
export type ShareMode = "live" | "fixed";
export const DEFAULT_SHARE_MODE: ShareMode = "live";
export const SHARE_MODE_LABEL: Record<ShareMode, string> = { live: "Con datos actualizados", fixed: "Como lo enviaste" };
export const SHARE_MODE_HELP: Record<ShareMode, string> = {
  live: "El fondo ve tus números más recientes. Si cargas o corriges un dato, lo ve corregido.",
  fixed: "El fondo ve los números tal cual estaban al enviar. Para mostrar un cambio, envías una versión nueva.",
};

// {período "YYYY-MM": {metric_id: {MONEDA | "none": valor | null}}}. Un metric_id ausente o un null = sin dato.
export type ValuesSnapshot = Record<string, Record<string, Record<string, number | null>>>;

// "YYYY-MM" fijado al crear el reporte. null = reporte legacy anterior a
// este campo: no se asume el mes en curso, la UI muestra un estado explícito.
export type ReportPeriod = string | null;

// Contrato 2026-10 (versiones): published_version es null si nunca se publicó.
// has_unpublished_changes se deriva en backend (updated_at del borrador vs
// last_published_at), nunca se guarda.
export type ReportSummary = {
  report_id: string;
  name: string;
  updated_at: string;
  period: ReportPeriod;
  published_version: number | null;
  last_published_at: string | null;
  has_unpublished_changes: boolean;
};

export type ReportBlock = { metric_id: string };

// notes: nota de la sección. Si el guardado manda la sección sin este campo,
// el backend la pierde, así que el editor siempre la reenvía (null si no hay).
export type ReportSection = { title: string; subtitle: string | null; blocks: ReportBlock[]; notes?: string | null };

export type ReportDetail = {
  report_id: string;
  company_id: string;
  name: string;
  period: ReportPeriod;
  sections: ReportSection[];
};

export type DeleteMetricDefinitionResponse = {
  success: boolean;
  records_deleted: number;
  affected_reports: { report_id: string; name: string }[];
};

export type ReportShare = {
  report_id: string;
  report_name: string;
  connection_id: string;
  counterpart_name: string;
  // D55 (aditivos): el modo y si el dueño lo eligió. Un backend viejo no los manda.
  mode?: ShareMode;
  mode_chosen?: boolean;
  version_id?: string | null;
  snapshot_missing?: boolean;
};

export type ExportReportPdfResponse = { download_url: string };

export type PublishReportResponse = { report_id: string; version: number; published_at: string };

export type ReportViewEventType = "open" | "heartbeat" | "close";

// Nunca mandar company_id/fund_id/connection_id acá — se derivan de la
// sesión del lado backend (contrato 2026-09-11).
export type TrackReportViewEventRequest = {
  report_id: string;
  event_type: ReportViewEventType;
  active_seconds?: number;
  scroll_pct?: number;
};

export type ReportAnalyticsByFund = { fund_id: string; opens: number; active_seconds: number; max_scroll_pct: number };
export type ReportAnalyticsByPerson = {
  viewer_user_id: string;
  viewer_name: string;
  opens: number;
  active_seconds: number;
  max_scroll_pct: number;
};

// Contrato 2026-10: aperturas agrupadas por la versión publicada que se abrió.
export type ReportAnalyticsByVersion = { version: number; opens: number; total_active_seconds: number };

export type ReportAnalytics = {
  report_id: string;
  total_opens: number;
  total_active_seconds: number;
  by_fund: ReportAnalyticsByFund[];
  by_person: ReportAnalyticsByPerson[];
  by_version?: ReportAnalyticsByVersion[];
};

// Los 8 campos originales de Revenue/Cash & Efficiency. submit-record ya
// acepta cualquier input_key que la company tenga definido (custom, o el
// catálogo default de Acquisition/Retention) — esta lista queda solo como
// sugerencia inicial en el datalist del campo "Campo" al crear una métrica
// de tipo input, no como restricción.
export const RAW_INPUT_KEYS = [
  "revenue",
  "new_mrr",
  "churned_mrr",
  "cash_balance",
  "monthly_burn",
  "headcount",
  "customers",
  "cac",
] as const;

// D96 F.3: resumen "enviado y visto" por fondo para el Dashboard del dueño o miembro de la startup. Sin personas del fondo.
export const LIST_REPORT_VIEWS_SUMMARY_URL = `${API_BASE_URL}/list-report-views-summary`;

export type ReportViewFund = {
  fund_id: string;
  fund_name: string;
  connection_id: string;
  version: number | null;
  mode: ShareMode;
  is_active: boolean;
  shared_at: string | null;
  first_viewed_at: string | null;
  last_viewed_at: string | null;
  opens: number;
};
export type ReportViewsSummary = { reports: { report_id: string; report_name: string; funds: ReportViewFund[] }[]; truncated: boolean };
