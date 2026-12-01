import { describe, expect, it, vi, beforeAll } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { GoogleTargetCard, ResyncResultPanel } from "@/components/sources/GoogleTargetCard";
import { ReviewSheet } from "@/components/sources/ReviewSheet";
import { ScheduleDialog } from "@/components/sources/ScheduleDialog";
import { SourcesHistory } from "@/components/sources/SourcesHistory";
import { LegacyConnectionCard } from "@/components/sources/OtherCards";
import type { SyncTarget, ResyncResponse } from "@/lib/workbookSync";
import type { SheetConnection } from "@/lib/sheetsIntegration";
import type { HistoryRow, TargetState } from "@/lib/sources";

beforeAll(() => {
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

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

const handlers = () => ({
  onResync: vi.fn(),
  onSchedule: vi.fn(),
  onPause: vi.fn(),
  onResume: vi.fn(),
  onReview: vi.fn(),
  onReconnect: vi.fn(),
  onReanalyze: vi.fn(),
  onHistory: vi.fn(),
  onDismissOutcome: vi.fn(),
});

function card(state: TargetState, t: SyncTarget = target(), extra: Partial<React.ComponentProps<typeof GoogleTargetCard>> = {}) {
  const h = handlers();
  render(<GoogleTargetCard target={t} state={state} canAct busy={false} nameOf={(id) => id} {...h} {...extra} />);
  return h;
}

describe("GoogleTargetCard", () => {
  it("al día: se puede actualizar, cambiar la frecuencia y pausar", () => {
    const h = card("scheduled");
    expect(screen.queryByText("Al día")).toBeNull();
    expect(screen.getByText("Se actualiza sola")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Actualizar ahora/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Pausar/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Cambiar frecuencia/ }));
    expect(h.onResync).toHaveBeenCalled();
    expect(h.onPause).toHaveBeenCalled();
    expect(h.onSchedule).toHaveBeenCalled();
  });

  it("con una revisión pendiente explica por qué y ofrece revisar, sin actualizar", () => {
    const h = card("needs_review", target({ status: "needs_review", review: { reason: "labels_changed", message: "x", diff: [], diff_total: 0 } }));
    expect(screen.getByText("Necesita tu revisión")).toBeTruthy();
    expect(screen.getByText(/Cambió el nombre de alguna fila o columna/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Actualizar ahora/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Revisar cambios/ }));
    expect(h.onReview).toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /^Abrir en Google/ }).getAttribute("href")).toContain("/spreadsheets/d/s1");
  });

  it("sin acceso a Google pide reconectar la cuenta", () => {
    const h = card("reconnect");
    expect(screen.getByText("Reconecta tu cuenta de Google")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Reconectar cuenta/ }));
    expect(h.onReconnect).toHaveBeenCalled();
  });

  it("en pausa se puede reanudar y muestra el motivo que dio el sistema", () => {
    const h = card("paused", target({ status: "paused", last_sync_error: "Pausamos la actualización automática después de 3 intentos fallidos." }));
    expect(screen.getByText(/después de 3 intentos fallidos/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Reanudar/ }));
    expect(h.onResume).toHaveBeenCalled();
  });

  it("un error al actualizar se muestra en la tarjeta con su mensaje y un reintento", () => {
    const h = card("scheduled", target(), { outcome: { kind: "error", code: "temporarily_unavailable", message: "Google no respondió a tiempo.", at: 1 } });
    expect(screen.getByRole("alert").textContent).toContain("Google no respondió a tiempo.");
    fireEvent.click(screen.getByRole("button", { name: "Probar de nuevo" }));
    expect(h.onResync).toHaveBeenCalled();
  });

  it("si la planilla no se puede actualizar sola, el paso es volver a analizarla", () => {
    const h = card("scheduled", target(), { outcome: { kind: "error", code: "resync_not_available", message: "Esta planilla no se puede actualizar.", at: 1 } });
    fireEvent.click(screen.getByRole("button", { name: /^Volver a analizar/ }));
    expect(h.onReanalyze).toHaveBeenCalled();
  });

  it("mientras actualiza, el botón lo dice y no se puede apretar de nuevo", () => {
    card("scheduled", target(), { busy: true });
    const b = screen.getByRole("button", { name: /^Actualizando/ }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
  });

  it("sin permiso no hay acciones, solo el historial", () => {
    card("scheduled", target(), { canAct: false });
    expect(screen.queryByRole("button", { name: /^Actualizar ahora/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Ver historial/ })).toBeTruthy();
  });
});

describe("ResyncResultPanel", () => {
  const result = (over: Partial<ResyncResponse>): ResyncResponse => ({ status: "updated", summary: { created: 3, updated: 1, unchanged: 40 }, ...over });
  const nameOf = (id: string) => (id === "ventas" ? "Ventas" : id);

  it("sin cambios lo dice en una línea", () => {
    render(<ResyncResultPanel result={{ status: "unchanged" }} nameOf={nameOf} onDismiss={vi.fn()} />);
    expect(screen.getByText("La planilla no cambió desde la última revisión.")).toBeTruthy();
  });

  it("cuenta lo que pasó y solo muestra los bloques que traen algo", () => {
    render(
      <ResyncResultPanel
        result={result({
          manual_value_preserved: [{ period: "2026-03", metric_id: "ventas", reason: "editado_a_mano", current_value: 12000, value_in_sheet: 11500 }],
          skipped_partial: [{ period: "2026-04", metric_id: "ventas" }],
          cleared_in_source: [{ period: "2026-02", metric_id: "ventas" }],
        })}
        nameOf={nameOf}
        onDismiss={vi.fn()}
      />
    );
    expect(screen.getByText(/3 valores nuevos, 1 corregido\. 40 sin cambios/)).toBeTruthy();
    expect(screen.getByText("Dejamos 1 valor como estaba")).toBeTruthy();
    expect(screen.getByText(/Ventas de marzo 2026: lo corregiste a mano \(hoy 12\.000, la planilla dice 11\.500\)/)).toBeTruthy();
    expect(screen.getByText(/abril 2026 todavía está incompleto/i)).toBeTruthy();
    expect(screen.getByText(/1 celda quedó vacía en la planilla/)).toBeTruthy();
    expect(screen.queryByText(/No pudimos actualizar el listado/)).toBeNull();
  });

  it("un listado que falló se explica y se reintenta", () => {
    render(<ResyncResultPanel result={result({ failed_datasets: [{ sheet: "Ventas", range: "A1:F9", connection_id: "c", message: "No pudimos leer el listado." }] })} nameOf={nameOf} onDismiss={vi.fn()} />);
    expect(screen.getByText("No pudimos actualizar el listado de la hoja «Ventas»")).toBeTruthy();
    expect(screen.getByText(/Lo reintentamos en la próxima actualización/)).toBeTruthy();
  });
});

describe("ReviewSheet", () => {
  const reviewing = target({
    status: "needs_review",
    review: {
      reason: "labels_changed",
      message: "Cambió",
      diff_total: 3,
      diff: [{ sheet: "Ventas", kind: "series", change: "labels_changed", message: "Cambiaron los nombres de las filas", added: ["Ventas online"], removed: ["Ventas"] }],
    },
  });

  it("muestra qué cambió, qué hacer y las salidas", () => {
    const onReanalyze = vi.fn();
    const onRecheck = vi.fn();
    render(<ReviewSheet target={reviewing} open busy={false} onOpenChange={vi.fn()} onReanalyze={onReanalyze} onRecheck={onRecheck} />);
    expect(screen.getByText("Cambió la estructura de «Finanzas 2026»")).toBeTruthy();
    expect(screen.getByText("Agregadas: «Ventas online»")).toBeTruthy();
    expect(screen.getByText("Quitadas: «Ventas»")).toBeTruthy();
    expect(screen.getByText("Y 2 cambios más.")).toBeTruthy();
    expect(screen.getByText(/Si los nombres nuevos son correctos/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Volver a analizar la planilla" }));
    fireEvent.click(screen.getByRole("button", { name: "Ya la arreglé, revisar de nuevo" }));
    expect(onReanalyze).toHaveBeenCalled();
    expect(onRecheck).toHaveBeenCalled();
  });

  it("mientras revisa de nuevo no se puede repetir", () => {
    render(<ReviewSheet target={reviewing} open busy onOpenChange={vi.fn()} onReanalyze={vi.fn()} onRecheck={vi.fn()} />);
    expect((screen.getByRole("button", { name: "Revisando…" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("cada motivo trae un paso concreto", () => {
    render(<ReviewSheet target={target({ status: "needs_review", review: { reason: "magnitude_changed", message: "x", diff: [], diff_total: 0 } })} open busy={false} onOpenChange={vi.fn()} onReanalyze={vi.fn()} onRecheck={vi.fn()} />);
    expect(screen.getByText(/mucho más grandes o más chicos/)).toBeTruthy();
  });
});

describe("ScheduleDialog", () => {
  const save = (ok = true, code?: string, message?: string) => vi.fn().mockResolvedValue({ ok, code, message });

  it("guarda la frecuencia elegida y la activa", async () => {
    const onSave = save();
    const onOpenChange = vi.fn();
    render(<ScheduleDialog target={target({ sync_frequency: "manual" })} open busy={false} onOpenChange={onOpenChange} onSave={onSave} onReview={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Frecuencia"), { target: { value: "weekly" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ target_id: "t1", sync_frequency: "weekly", enabled: true }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("una hora fija se elige en la hora del dispositivo y se manda en UTC", async () => {
    const onSave = save();
    render(<ScheduleDialog target={target()} open busy={false} onOpenChange={vi.fn()} onSave={onSave} onReview={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Frecuencia"), { target: { value: "daily_fixed_hour" } });
    fireEvent.change(screen.getByLabelText("Hora"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    const body = onSave.mock.calls[0][0];
    const expectedUtc = (() => { const d = new Date(); d.setHours(8, 0, 0, 0); return d.getUTCHours(); })();
    expect(body).toMatchObject({ sync_frequency: "daily_fixed_hour", sync_hour_utc: expectedUtc, enabled: true });
  });

  it("solo cuando yo lo pida no activa nada", async () => {
    const onSave = save();
    render(<ScheduleDialog target={target()} open busy={false} onOpenChange={vi.fn()} onSave={onSave} onReview={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Frecuencia"), { target: { value: "manual" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ target_id: "t1", sync_frequency: "manual" }));
  });

  it("con una revisión pendiente manda a revisar antes de programar", async () => {
    const onReview = vi.fn();
    render(<ScheduleDialog target={target()} open busy={false} onOpenChange={vi.fn()} onSave={save(false, "needs_review_pending", "x")} onReview={onReview} />);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await screen.findByText("Antes de programar, revisa los cambios de la planilla.");
    fireEvent.click(screen.getByRole("button", { name: /^Revisar cambios/ }));
    expect(onReview).toHaveBeenCalled();
  });

  it("otro error se muestra con el mensaje del backend y no cierra", async () => {
    const onOpenChange = vi.fn();
    render(<ScheduleDialog target={target()} open busy={false} onOpenChange={onOpenChange} onSave={save(false, "frequency_below_minimum", "La frecuencia mínima es de 1 hora.")} onReview={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await screen.findByText("La frecuencia mínima es de 1 hora.");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});

describe("SourcesHistory", () => {
  const row = (over: Partial<HistoryRow>): HistoryRow => ({ id: "r1", kind: "upload", title: "Cargaste «Ventas»", when: "2026-10-12T14:32:00Z", meta: "meta", status: "applied", undoable: true, workbook: "Ventas", confirmationId: "c1", ...over });
  const base = { manual: [] as HistoryRow[], workbooks: ["Ventas"], filter: "all" as const, workbook: null, hasMoreRemote: false, loadingMore: false, onLoadMore: vi.fn(), onFilter: vi.fn(), onWorkbook: vi.fn(), onUndo: vi.fn() };

  it("el dueño puede deshacer una carga deshacible", () => {
    const onUndo = vi.fn();
    render(<SourcesHistory {...base} imports={[row({})]} canUndo onUndo={onUndo} />);
    fireEvent.click(screen.getByRole("button", { name: /^Deshacer/ }));
    expect(onUndo).toHaveBeenCalledWith("c1");
  });

  it("una carga a medio deshacer ofrece seguir y una ya deshecha no ofrece nada", () => {
    render(<SourcesHistory {...base} imports={[row({ id: "p", status: "partial", confirmationId: "p" }), row({ id: "u", status: "undone", undoable: false, confirmationId: "u" })]} canUndo />);
    expect(screen.getByRole("button", { name: /^Seguir deshaciendo/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Deshacer/ })).toBeNull();
    expect(screen.getByText("Deshecha")).toBeTruthy();
  });

  it("un miembro no ve deshacer y se le dice quién puede", () => {
    render(<SourcesHistory {...base} imports={[row({})]} canUndo={false} />);
    expect(screen.queryByRole("button", { name: /^Deshacer/ })).toBeNull();
    expect(screen.getByText("Solo el dueño de la startup puede deshacer cargas.")).toBeTruthy();
  });

  it("sin cargas explica qué va a aparecer y con filtros sin resultados ofrece limpiarlos", () => {
    const { rerender } = render(<SourcesHistory {...base} imports={[]} workbooks={[]} canUndo />);
    expect(screen.getByText("Aquí verás cada carga de datos")).toBeTruthy();
    const onFilter = vi.fn();
    rerender(<SourcesHistory {...base} imports={[row({})]} filter="manual" onFilter={onFilter} canUndo />);
    expect(screen.getByText("No hay movimientos con estos filtros.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpiar filtros" }));
    expect(onFilter).toHaveBeenCalledWith("all");
  });

  it("muestra de a 8 y pide más al servidor cuando se acaban", () => {
    const many = Array.from({ length: 9 }, (_, i) => row({ id: `r${i}`, confirmationId: `c${i}`, title: `Carga ${i}` }));
    const onLoadMore = vi.fn();
    render(<SourcesHistory {...base} imports={many} canUndo hasMoreRemote onLoadMore={onLoadMore} />);
    expect(screen.queryByText("Carga 8")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver más" }));
    expect(screen.getByText("Carga 8")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver más" }));
    expect(onLoadMore).toHaveBeenCalled();
  });
});

describe("LegacyConnectionCard", () => {
  const conn = { connection_id: "k1", source: "sheet", account_id: "a1", google_account_email: "a@b.c", spreadsheet_id: "s", upload_id: null, spreadsheet_name: "Marketing", sheet_name: "Ventas", period_column: "mes", field_mappings: null, last_synced_at: new Date(Date.now() - 50 * 86400000).toISOString(), last_sync_status: "success", created_at: "2026-09-01T00:00:00Z", data_role: null, sync_mode: "live", sync_frequency: null, sync_hour_utc: null, next_sync_at: null, freshness_sla: null } as unknown as SheetConnection;

  it("una lectura de hace dos meses no se presenta como al día", () => {
    render(<LegacyConnectionCard connection={conn} busy={false} onSync={vi.fn()} onReconnect={vi.fn()} />);
    expect(screen.getByText("Hace mucho que no se actualiza")).toBeTruthy();
    expect(screen.queryByText("Al día")).toBeNull();
  });

  it("eliminar pide confirmar y explica qué se pierde antes de volver a conectar", () => {
    const onReconnect = vi.fn();
    render(<LegacyConnectionCard connection={conn} busy={false} onSync={vi.fn()} onReconnect={onReconnect} />);
    fireEvent.click(screen.getByRole("button", { name: /^Eliminar y volver a conectar/ }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText(/Los valores mensuales que ya están en Métricas no cambian/)).toBeTruthy();
    expect(within(dialog).getByText(/no se puede deshacer/)).toBeTruthy();
    expect(onReconnect).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar y volver a conectar" }));
    expect(onReconnect).toHaveBeenCalled();
  });
});
