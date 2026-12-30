import { describe, expect, it } from "vitest";
import { allLoads, excelLoads, importMeta, importRow, manualRows, mergeHistory, nextRunLabel, relativeTime, scheduleLine, targetState, longDate } from "@/lib/sources";
import type { SyncTarget, WorkbookImport } from "@/lib/workbookSync";

const target = (over: Partial<SyncTarget> = {}): SyncTarget => ({
  target_id: "t1",
  spreadsheet_id: "s1",
  file_name: "Finanzas 2026",
  include_sheets: null,
  sync_frequency: "daily",
  sync_hour_utc: null,
  next_sync_at: null,
  enabled: true,
  status: "active",
  review: null,
  last_sync_at: null,
  last_sync_status: null,
  last_sync_error: null,
  consecutive_failures: 0,
  anchors: [],
  not_resyncable_total: 0,
  resync_available: true,
  ...over,
});

const imp = (over: Partial<WorkbookImport> = {}): WorkbookImport => ({
  confirmation_id: "c1",
  file_name: "Ventas 2026.xlsx",
  source: "excel",
  include_sheets: null,
  status: "applied",
  finished_at: "2026-10-12T14:32:00Z",
  records_written: 120,
  summary: {},
  metrics_connected: [{ metric_id: "m1", periods_loaded: 6, first_period: "2026-01", last_period: "2026-06" }],
  metrics_connected_count: 1,
  undo_status: null,
  undoable: true,
  undo_blocked_reason: null,
  origin: "confirm",
  triggered_by: "manual",
  ...over,
});

describe("targetState", () => {
  const none = new Set<string>();
  it("una revisión pendiente manda sobre todo lo demás", () => {
    expect(targetState(target({ status: "needs_review", last_sync_status: "error" }), none)).toBe("needs_review");
  });
  it("perder el acceso a Google se reconoce por la cuenta o por el aviso del backend", () => {
    expect(targetState(target(), new Set(["a1"]), "a1")).toBe("reconnect");
    expect(targetState(target({ status: "paused", last_sync_error: "Perdimos el acceso a Google. Reconecta la cuenta." }), none)).toBe("reconnect");
  });
  it("pausada, con error, manual, sin próxima fecha y programada", () => {
    expect(targetState(target({ status: "paused" }), none)).toBe("paused");
    expect(targetState(target({ last_sync_status: "error" }), none)).toBe("error");
    expect(targetState(target({ sync_frequency: "manual", enabled: false }), none)).toBe("manual");
    expect(targetState(target({ enabled: false }), none)).toBe("unscheduled");
    expect(targetState(target(), none)).toBe("scheduled");
  });
});

describe("fechas en voseo", () => {
  const now = new Date(2026, 9, 27, 12, 0);
  it("dice hoy, mañana o la fecha de la próxima ejecución", () => {
    expect(nextRunLabel(new Date(2026, 9, 27, 18, 30).toISOString(), now)).toBe("hoy 18:30");
    expect(nextRunLabel(new Date(2026, 9, 28, 8, 0).toISOString(), now)).toBe("mañana 08:00");
    expect(nextRunLabel(new Date(2026, 10, 3, 8, 0).toISOString(), now)).toBe("3 de noviembre 08:00");
    expect(nextRunLabel(null, now)).toBeNull();
  });
  it("hace cuánto, sin inventar", () => {
    const t = Date.UTC(2026, 9, 27, 12, 0);
    expect(relativeTime(new Date(t - 2 * 3600000).toISOString(), t)).toBe("hace 2 horas");
    expect(relativeTime(new Date(t - 60000).toISOString(), t)).toBe("hace 1 minuto");
    expect(relativeTime(null, t)).toBe("todavía no");
  });
  it("la línea de programación", () => {
    expect(scheduleLine(target({ sync_frequency: "manual" }))).toBe("Se actualiza cuando tú lo pidas.");
    expect(scheduleLine(target({ sync_frequency: "daily", next_sync_at: new Date(2026, 9, 28, 8, 0).toISOString() }), new Date(2026, 9, 27, 12, 0))).toBe("Se actualiza una vez por día. Próxima: mañana 08:00.");
  });
  it("fecha larga", () => {
    expect(longDate("2026-10-03T12:00:00")).toBe("3 de octubre de 2026");
  });
});

describe("planillas cargadas", () => {
  it("las cargas de Excel se agrupan por archivo y las deshechas no cuentan", () => {
    const loads = excelLoads([
      imp({ confirmation_id: "a", finished_at: "2026-10-01T10:00:00Z" }),
      imp({ confirmation_id: "b", finished_at: "2026-10-12T10:00:00Z" }),
      imp({ confirmation_id: "c", file_name: "Costos.csv", status: "undone" }),
      imp({ confirmation_id: "d", file_name: null }),
      imp({ confirmation_id: "e", file_name: "Pipeline", source: "sheet" }),
    ]);
    expect(loads).toHaveLength(1);
    expect(loads[0].fileName).toBe("Ventas 2026.xlsx");
    expect(loads[0].lastImport.confirmation_id).toBe("b");
    expect(loads[0].imports).toHaveLength(2);
  });
  it("un miembro ve las de Excel y de Google", () => {
    expect(allLoads([imp(), imp({ confirmation_id: "g", file_name: "Pipeline", source: "sheet" })])).toHaveLength(2);
  });
});

describe("historial", () => {
  it("deshacer solo se ofrece al dueño y si la carga se puede deshacer", () => {
    expect(importRow(imp(), true).undoable).toBe(true);
    expect(importRow(imp(), false).undoable).toBe(false);
    expect(importRow(imp({ undoable: false, undo_blocked_reason: "no_journal" }), true).undoable).toBe(false);
    const partial = importRow(imp({ undo_status: "partial", undoable: false }), true);
    expect(partial.status).toBe("partial");
    expect(partial.undoable).toBe(true);
  });
  it("una carga deshecha no se puede deshacer de nuevo", () => {
    const r = importRow(imp({ undo_status: "undone", undoable: false }), true);
    expect(r.status).toBe("undone");
    expect(r.undoable).toBe(false);
  });
  it("una actualización automática se rotula y cuenta qué pasó", () => {
    const r = importRow(imp({ origin: "resync", triggered_by: "schedule", summary: { created: 3, updated: 1, unchanged: 40 } }), true);
    expect(r.kind).toBe("schedule");
    expect(r.title).toBe("Actualización automática de «Ventas 2026.xlsx»");
    expect(importMeta(imp({ origin: "resync", summary: { created: 3, updated: 1, unchanged: 40 } }))).toContain("3 nuevos, 1 corregido, 40 sin cambios");
    expect(importMeta(imp({ origin: "resync", summary: { created: 0, updated: 0, unchanged: 0 } }))).toContain("Solo actualizó listados");
  });
  it("las cargas a mano salen del registro viejo y las de planilla no se repiten", () => {
    const rows = manualRows([
      { import_log_id: "m1", source_type: "manual_form", period: "2026-04", status: "success", rows_processed: 3, rows_rejected: 0, finished_at: "2026-10-07T10:51:00Z", started_at: "2026-10-07T10:51:00Z" },
      { import_log_id: "w1", source_type: "workbook_import", period: null, status: "success", rows_processed: 7, rows_rejected: 0, finished_at: "2026-10-17T12:20:00Z", started_at: "2026-10-17T12:20:00Z" },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe("Carga a mano: abril 2026");
    expect(rows[0].meta).toContain("3 valores guardados");
  });
  it("las cargas hechas por la IA se titulan Carga desde una IA y no entran en el filtro A mano", () => {
    const [ai, manual] = manualRows([
      { import_log_id: "a", source_type: "manual_form", period: "2026-04", status: "success", rows_processed: 2, rows_rejected: 0, finished_at: "2026-10-07T10:51:00Z", started_at: "2026-10-07T10:51:00Z", triggered_by: "mcp" },
      { import_log_id: "b", source_type: "manual_form", period: "2026-05", status: "success", rows_processed: 1, rows_rejected: 0, finished_at: "2026-10-06T10:51:00Z", started_at: "2026-10-06T10:51:00Z", triggered_by: "manual" },
    ]);
    expect(ai.title).toBe("Carga desde una IA: abril 2026");
    expect(manual.title).toBe("Carga a mano: mayo 2026");
    expect(mergeHistory([], [ai, manual], "manual", null).map((r) => r.id)).toEqual(["b"]);
    expect(mergeHistory([], [ai, manual], "all", null)).toHaveLength(2);
  });
  it("los filtros por tipo y por planilla", () => {
    const upload = importRow(imp({ confirmation_id: "u" }), true);
    const auto = importRow(imp({ confirmation_id: "r", origin: "resync", triggered_by: "schedule", file_name: "Finanzas 2026" }), true);
    const [manual] = manualRows([{ import_log_id: "m", source_type: "manual_form", period: null, status: "success", rows_processed: 1, rows_rejected: 0, finished_at: "2026-10-01T00:00:00Z", started_at: "2026-10-01T00:00:00Z" }]);
    expect(mergeHistory([upload, auto], [manual], "all", null)).toHaveLength(3);
    expect(mergeHistory([upload, auto], [manual], "resync", null).map((r) => r.id)).toEqual(["r"]);
    expect(mergeHistory([upload, auto], [manual], "manual", null)).toHaveLength(1);
    expect(mergeHistory([upload, auto], [manual], "all", "Finanzas 2026").map((r) => r.id)).toEqual(["r"]);
  });
});
