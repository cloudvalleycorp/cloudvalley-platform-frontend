import { useMemo, useState } from "react";
import { Button } from "@/components/ds";
import { EmptyState } from "@/components/EmptyState";
import { mergeHistory, type HistoryFilter, type HistoryRow } from "@/lib/sources";
import { StatusPill } from "@/components/sources/SourceBits";

const PAGE = 8;

const FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: "all", label: "Todo" },
  { value: "manual", label: "Cargas a mano" },
  { value: "upload", label: "Planillas cargadas" },
  { value: "resync", label: "Actualizaciones" },
];

const SELECT =
  "min-h-btn-lg rounded-btn border border-border-control bg-bg px-3 text-base focus-visible:outline-none focus-visible:shadow-focus";

// Historial único: cargas a mano, planillas cargadas y actualizaciones (manuales y automáticas), con deshacer donde se puede.
export function SourcesHistory({
  imports,
  manual,
  workbooks,
  filter,
  workbook,
  canUndo,
  hasMoreRemote,
  loadingMore,
  onLoadMore,
  onFilter,
  onWorkbook,
  onUndo,
  onLoadValues,
}: {
  imports: HistoryRow[];
  manual: HistoryRow[];
  workbooks: string[];
  filter: HistoryFilter;
  workbook: string | null;
  canUndo: boolean;
  hasMoreRemote: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onFilter: (f: HistoryFilter) => void;
  onWorkbook: (w: string | null) => void;
  onUndo: (confirmationId: string) => void;
  /** Sin esto no se ofrece cargar (la pantalla ya lo ofrece arriba). */
  onLoadValues?: () => void;
}) {
  const [shown, setShown] = useState(PAGE);
  const rows = useMemo(() => mergeHistory(imports, manual, filter, workbook), [imports, manual, filter, workbook]);
  const visible = rows.slice(0, shown);
  const hasMore = rows.length > shown || hasMoreRemote;
  const filtered = filter !== "all" || !!workbook;
  const anything = imports.length + manual.length > 0;

  return (
    <section aria-labelledby="hist-title" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="hist-title" className="text-base font-medium text-text-secondary">Historial de cargas</h2>
        {anything && (
          <div className="flex flex-wrap gap-3">
            <select aria-label="Tipo de movimiento" value={filter} onChange={(e) => { setShown(PAGE); onFilter(e.target.value as HistoryFilter); }} className={SELECT}>
              {FILTERS.map((f) => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </select>
            {workbooks.length > 0 && (
              <select aria-label="Planilla" value={workbook ?? ""} onChange={(e) => { setShown(PAGE); onWorkbook(e.target.value || null); }} className={SELECT}>
                <option value="">Todas las planillas</option>
                {workbooks.map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {!anything ? (
        <div className="rounded-card border border-border bg-surface-card">
          <EmptyState
            bordered={false}
            title="Aquí verás cada carga de datos"
            description="Con su fecha, para saber de dónde sale cada número. Todavía no hay ninguna."
            action={onLoadValues ? { label: "Cargar valores", onClick: onLoadValues } : undefined}
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-card border border-border bg-surface-card p-6 text-base">
          <p>No hay movimientos con estos filtros.</p>
          {filtered && (
            <Button type="button" variant="ghost" className="mt-1" onClick={() => { onFilter("all"); onWorkbook(null); }}>Limpiar filtros</Button>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-card" aria-label="Movimientos">
          {visible.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div className="min-w-0 space-y-1">
                <p className="break-words text-base font-medium">{r.title}</p>
                <p className="text-xs text-text-secondary">{r.meta}</p>
                {r.undoNote && <p className="text-xs text-text-secondary">{r.undoNote}</p>}
              </div>
              <div className="flex items-center gap-3">
                {/* Lo aplicado es el estado normal y no lleva etiqueta: se marca solo lo deshecho (D49). */}
                {r.status !== "applied" && (
                  <StatusPill tone={r.status === "partial" ? "warn" : "neutral"}>
                    {r.status === "partial" ? "Deshecha en parte" : "Deshecha"}
                  </StatusPill>
                )}
                {canUndo && r.undoable && r.confirmationId && (
                  <Button type="button" variant="secondary" onClick={() => onUndo(r.confirmationId!)} aria-label={`${r.status === "partial" ? "Seguir deshaciendo" : "Deshacer"}: ${r.title}`}>
                    {r.status === "partial" ? "Seguir deshaciendo" : "Deshacer"}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {hasMore && rows.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          disabled={loadingMore}
          onClick={() => {
            if (rows.length > shown) setShown((n) => n + PAGE);
            else onLoadMore();
          }}
        >
          {loadingMore ? "Cargando…" : "Ver más"}
        </Button>
      )}
      {!canUndo && anything && <p className="text-xs text-text-secondary">Solo el dueño de la startup puede deshacer cargas.</p>}
    </section>
  );
}
