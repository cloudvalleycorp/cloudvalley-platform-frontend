import type { SheetConnection } from "@/lib/sheetsIntegration";
import type { LastSyncStatus, SyncFrequency, SyncTarget, WorkbookImport } from "@/lib/workbookSync";
import { frequencyLabel } from "@/lib/workbookSync";
import { computeFreshness } from "@/lib/dataFreshness";

// Lógica pura de la pantalla Fuentes: qué estado tiene cada planilla, cómo se dice en voseo y cómo se agrupa el historial.

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function longDate(iso: string | null | undefined): string {
  if (!iso) return "sin fecha";
  const d = new Date(iso);
  return `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`;
}

// "2026-03" en una frase: "marzo 2026". En selectores y tablas se sigue usando el formato corto ("mar 2026").
export function monthYear(period: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : period;
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "sin fecha";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${longDate(iso)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// "hace 2 horas". Una fecha futura (próxima ejecución) se dice con `nextRunLabel`.
export function relativeTime(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "todavía no";
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} ${hours === 1 ? "hora" : "horas"}`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `hace ${days} ${days === 1 ? "día" : "días"}`;
  return `el ${longDate(iso)}`;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

// "mañana 08:00", "hoy 18:30" o "27 de octubre 08:00" en la hora del dispositivo.
export function nextRunLabel(iso: string | null | undefined, now: Date = new Date()): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(d) - start(now)) / 86400000);
  const hour = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (days === 0) return `hoy ${hour}`;
  if (days === 1) return `mañana ${hour}`;
  return `${d.getDate()} de ${MONTHS[d.getMonth()]} ${hour}`;
}

export type TargetState =
  | "needs_review"
  | "reconnect"
  | "reanalyze"
  | "stale"
  | "paused"
  | "error"
  | "unscheduled"
  | "scheduled"
  | "manual";

// Perder el acceso a Google se reconoce por el código que manda el backend y, si todavía no lo manda, por su mensaje real.
const LOST_ACCESS = /perdió acceso|vuelve a conectar tu cuenta de Google|acceso a Google|reconect/i;

export function lostGoogleAccess(t: SyncTarget): boolean {
  return t.pause_code === "reconnect_required" || LOST_ACCESS.test(t.last_sync_error ?? "");
}

// Una cuenta de Google que pidió reconectar, o ninguna cuenta conectada, hace que sus planillas pidan lo mismo.
export function targetState(
  t: SyncTarget,
  reconnectAccountIds: ReadonlySet<string>,
  accountIdOfTarget?: string | null,
  opts: { noUsableAccount?: boolean } = {}
): TargetState {
  if (t.status === "needs_review") return "needs_review";
  const accountId = accountIdOfTarget ?? t.account_id ?? null;
  // Sin saber de qué cuenta es la planilla, si alguna cuenta pide reconectar y la planilla está fallando, se ofrece reconectar.
  const failing = t.status === "paused" || t.last_sync_status === "error" || t.last_sync_status === "paused";
  if (lostGoogleAccess(t) || (!accountId && failing && reconnectAccountIds.size > 0) || (accountId && reconnectAccountIds.has(accountId)) || opts.noUsableAccount) return "reconnect";
  // Una planilla que no se puede releer pide volver a analizarla: sin eso "Actualizar ahora" no puede funcionar.
  if (!t.resync_available) return "reanalyze";
  if (t.status === "paused" || t.last_sync_status === "paused") return "paused";
  if (t.last_sync_status === "error") return "error";
  if (t.sync_frequency === "manual") {
    // Una planilla que se actualiza a pedido y hace más de una semana que no se lee no está "al día".
    const age = computeFreshness(t.last_sync_at).label;
    return age === "stale" || age === "critical" ? "stale" : "manual";
  }
  // Programada pero sin próxima ejecución: la persona la reactiva guardando la frecuencia de nuevo.
  if (!t.enabled) return "unscheduled";
  return "scheduled";
}

// Estados normales: no llevan etiqueta, se avisa solo cuando algo pide atención (D49).
export const QUIET_STATES: readonly TargetState[] = ["scheduled", "manual"];

// Cómo se mantiene una planilla de Google, en palabras.
export function googleKindLine(t: Pick<SyncTarget, "sync_frequency">): string {
  return t.sync_frequency === "manual" ? "Se actualiza cuando tú lo pidas" : "Se actualiza sola";
}

export const STATE_PILL: Record<TargetState, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  needs_review: { label: "Necesita tu revisión", tone: "warn" },
  reconnect: { label: "Reconecta tu cuenta de Google", tone: "bad" },
  reanalyze: { label: "Falta un paso", tone: "warn" },
  paused: { label: "En pausa", tone: "neutral" },
  error: { label: "No pudimos actualizarla", tone: "bad" },
  stale: { label: "Desactualizada", tone: "warn" },
  unscheduled: { label: "Sin próxima fecha", tone: "warn" },
  scheduled: { label: "Al día", tone: "ok" },
  manual: { label: "Al día", tone: "ok" },
};

// El último resultado en una frase: "Actualizada hace 2 horas. 3 valores nuevos y 1 corregido."
export function lastResultLine(t: SyncTarget, now?: number): string {
  if (!t.last_sync_at) return "Cargada. Todavía no se actualizó.";
  const when = relativeTime(t.last_sync_at, now);
  const status: LastSyncStatus | null = t.last_sync_status;
  if (status === "unchanged") return `Revisada ${when}. La planilla no cambió.`;
  if (status === "updated") return `Actualizada ${when}.`;
  return `Última lectura ${when}.`;
}

export function scheduleLine(t: SyncTarget, now?: Date): string {
  if (t.sync_frequency === "manual") return "Se actualiza cuando tú lo pidas.";
  const next = nextRunLabel(t.next_sync_at, now);
  const base = `Se actualiza ${frequencyLabel(t.sync_frequency as SyncFrequency).toLowerCase()}`;
  return next ? `${base}. Próxima: ${next}.` : `${base}.`;
}

// ---------------------------------------------------------------------------
// Planillas de Excel: salen de lo que se cargó (no hay destino de actualización).

export type ExcelLoad = { key: string; fileName: string; lastImport: WorkbookImport; imports: WorkbookImport[]; values: number; metrics: number };

// Una carga se agrupa por nombre de archivo. Las cargas viejas sin nombre no forman una planilla.
function loadsOf(imports: WorkbookImport[], source: "excel" | "sheet" | null): ExcelLoad[] {
  const groups = new Map<string, WorkbookImport[]>();
  for (const i of imports) {
    if (!i.file_name || i.status === "undone" || i.undo_status === "undone") continue;
    if (source && i.source !== source) continue;
    groups.set(i.file_name, [...(groups.get(i.file_name) ?? []), i]);
  }
  return Array.from(groups.entries())
    .map(([fileName, list]) => {
      const sorted = [...list].sort((a, b) => (b.finished_at ?? "").localeCompare(a.finished_at ?? ""));
      const metrics = new Set(sorted.flatMap((i) => (i.metrics_connected ?? []).map((m) => m.metric_id)));
      return { key: fileName, fileName, lastImport: sorted[0], imports: sorted, values: sorted[0].records_written, metrics: metrics.size };
    })
    .sort((a, b) => (b.lastImport.finished_at ?? "").localeCompare(a.lastImport.finished_at ?? ""));
}

export const excelLoads = (imports: WorkbookImport[]): ExcelLoad[] => loadsOf(imports, "excel");
// Todas las planillas cargadas, de Excel o de Google: es lo que ve un miembro del equipo.
export const allLoads = (imports: WorkbookImport[]): ExcelLoad[] => loadsOf(imports, null);

export function excelLine(l: ExcelLoad): string {
  const values = `${l.values.toLocaleString("es-AR")} ${l.values === 1 ? "valor" : "valores"}`;
  const metrics = `${l.metrics} ${l.metrics === 1 ? "métrica" : "métricas"}`;
  return `Última versión: ${longDate(l.lastImport.finished_at)}. ${values} en ${metrics}.`;
}

// ---------------------------------------------------------------------------
// Conexiones anteriores: las que no se crearon con el flujo de planillas.

export function isLegacyConnection(c: SheetConnection): boolean {
  return !c.region_import;
}

// Los listados guardados por el flujo nuevo (para resolver entidades o ver duplicados).
export function regionConnectionsFor(connections: SheetConnection[], opts: { spreadsheetId?: string | null; fileName?: string | null }): SheetConnection[] {
  return connections.filter(
    (c) => c.region_import && ((opts.spreadsheetId && c.spreadsheet_id === opts.spreadsheetId) || (!!opts.fileName && c.spreadsheet_name === opts.fileName))
  );
}

// ---------------------------------------------------------------------------
// Historial unificado

export type HistoryKind = "manual" | "ai" | "upload" | "resync" | "schedule";
export type HistoryFilter = "all" | "manual" | "upload" | "resync";

export type HistoryRow = {
  id: string;
  kind: HistoryKind;
  title: string;
  when: string | null;
  meta: string;
  status: "applied" | "partial" | "undone" | "other";
  undoable: boolean;
  // Por qué no se puede deshacer, en una frase, cuando la carga no se puede.
  undoNote?: string;
  workbook: string | null;
  confirmationId?: string;
};

export function importTitle(i: WorkbookImport): string {
  const name = i.file_name ? `«${i.file_name}»` : "una planilla";
  if (i.origin === "resync") return i.triggered_by === "schedule" ? `Actualización automática de ${name}` : `Actualizaste ${name}`;
  return `Cargaste ${name}`;
}

export function importMeta(i: WorkbookImport): string {
  const when = dateTime(i.finished_at);
  if (i.origin === "resync") {
    const s = i.summary as { created?: number; updated?: number; unchanged?: number };
    const parts: string[] = [];
    if (s.created) parts.push(`${s.created} ${s.created === 1 ? "nuevo" : "nuevos"}`);
    if (s.updated) parts.push(`${s.updated} ${s.updated === 1 ? "corregido" : "corregidos"}`);
    if (s.unchanged) parts.push(`${s.unchanged} sin cambios`);
    return `${when} · ${parts.length ? parts.join(", ") : "Solo actualizó listados"}`;
  }
  const values = `${i.records_written.toLocaleString("es-AR")} ${i.records_written === 1 ? "valor" : "valores"}`;
  const count = i.metrics_connected_count ?? i.metrics_connected?.length ?? 0;
  return `${when} · ${values}${count ? ` · ${count} ${count === 1 ? "métrica" : "métricas"}` : ""}`;
}

const UNDO_NOTE: Record<string, string> = {
  no_journal: "Esta carga es anterior al registro de deshacer, así que no se puede deshacer.",
  nothing_to_undo: "No escribió valores que se puedan deshacer.",
  in_progress: "Se está deshaciendo en este momento.",
};

export function importRow(i: WorkbookImport, canUndo: boolean): HistoryRow {
  const status: HistoryRow["status"] = i.undo_status === "undone" || i.status === "undone" ? "undone" : i.undo_status === "partial" ? "partial" : "applied";
  return {
    id: i.confirmation_id,
    kind: i.origin === "resync" ? (i.triggered_by === "schedule" ? "schedule" : "resync") : "upload",
    title: importTitle(i),
    when: i.finished_at,
    meta: importMeta(i),
    status,
    undoable: canUndo && (i.undoable || i.undo_status === "partial"),
    undoNote:
      canUndo && !i.undoable && i.undo_status !== "partial" && i.undo_status !== "undone" && i.undo_blocked_reason
        ? i.origin === "resync" && (i.undo_blocked_reason === "no_journal" || i.undo_blocked_reason === "nothing_to_undo")
          ? "Esta actualización solo cambió listados: no hay valores para deshacer."
          : UNDO_NOTE[i.undo_blocked_reason]
        : undefined,
    workbook: i.file_name,
    confirmationId: i.confirmation_id,
  };
}

export type ManualLog = { import_log_id: string; source_type: string; period: string | null; status: string; rows_processed: number; rows_rejected: number; finished_at: string | null; started_at: string; triggered_by?: string | null };

const MANUAL_SOURCES = new Set(["manual_form", "sheet", "stripe"]);
const SOURCE_TITLE: Record<string, string> = { sheet: "Lectura de una hoja de Google", stripe: "Carga desde Stripe" };

// Las cargas a mano y de integraciones viejas. Las de planilla ya salen de list-workbook-imports: no se repiten.
export function manualRows(logs: ManualLog[]): HistoryRow[] {
  return logs
    .filter((l) => MANUAL_SOURCES.has(l.source_type))
    .map((l) => {
      const n = l.rows_processed;
      const manual = l.source_type === "manual_form";
      // Lo cargado por la IA (MCP) también se guarda como manual_form: se distingue por triggered_by.
      const byAi = manual && l.triggered_by === "mcp";
      return {
        id: l.import_log_id,
        kind: (byAi ? "ai" : manual ? "manual" : l.source_type === "sheet" ? "resync" : "upload") as HistoryKind,
        title: byAi ? (l.period ? `Carga desde una IA: ${periodWord(l.period)}` : "Carga desde una IA") : manual ? (l.period ? `Carga a mano: ${periodWord(l.period)}` : "Carga a mano") : (SOURCE_TITLE[l.source_type] ?? "Carga"),
        when: l.finished_at ?? l.started_at,
        meta: `${dateTime(l.finished_at ?? l.started_at)} · ${n} ${n === 1 ? "valor guardado" : "valores guardados"}${l.rows_rejected ? `, ${l.rows_rejected} rechazados` : ""}`,
        status: "applied" as const,
        undoable: false,
        workbook: null,
      };
    });
}

function periodWord(p: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(p);
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : p;
}

export function mergeHistory(imports: HistoryRow[], manual: HistoryRow[], filter: HistoryFilter, workbook: string | null): HistoryRow[] {
  return [...imports, ...manual]
    .filter((r) => {
      if (filter === "manual") return r.kind === "manual";
      if (filter === "upload") return r.kind === "upload";
      if (filter === "resync") return r.kind === "resync" || r.kind === "schedule";
      return true;
    })
    .filter((r) => !workbook || r.workbook === workbook)
    .sort((a, b) => (b.when ?? "").localeCompare(a.when ?? ""));
}
