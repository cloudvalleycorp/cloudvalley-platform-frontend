import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { cn } from "@/lib/utils";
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
  "min-h-11 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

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
        <h2 id="hist-title" className="text-[0.6875rem] font-semibold uppercase tracking-wide text-muted-foreground">Historial de cargas</h2>
        {anything && (
          <div className="flex flex-wrap gap-2.5">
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
        <EmptyState title="Todavía no hay cargas" description="Cuando subas una planilla o cargues un valor, aparece aquí." />
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-6 text-sm">
          <p>No hay movimientos con estos filtros.</p>
          {filtered && (
            <Button type="button" variant="ghost" className="mt-1 min-h-11 px-2" onClick={() => { onFilter("all"); onWorkbook(null); }}>Limpiar filtros</Button>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card" aria-label="Movimientos">
          {visible.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
              <div className="min-w-0 space-y-0.5">
                <p className="break-words text-sm font-medium">{r.title}</p>
                <p className="text-xs text-muted-foreground">{r.meta}</p>
                {r.undoNote && <p className="text-xs text-muted-foreground">{r.undoNote}</p>}
              </div>
              <div className="flex items-center gap-2.5">
                {/* Lo aplicado es el estado normal y no lleva etiqueta: se marca solo lo deshecho (D49). */}
                {r.status !== "applied" && (
                  <StatusPill tone={r.status === "partial" ? "warn" : "neutral"}>
                    {r.status === "partial" ? "Deshecha en parte" : "Deshecha"}
                  </StatusPill>
                )}
                {canUndo && r.undoable && r.confirmationId && (
                  <Button type="button" variant="outline" onClick={() => onUndo(r.confirmationId!)} className={cn("min-h-11")} aria-label={`${r.status === "partial" ? "Seguir deshaciendo" : "Deshacer"}: ${r.title}`}>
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
          className="min-h-11 px-2"
          disabled={loadingMore}
          onClick={() => {
            if (rows.length > shown) setShown((n) => n + PAGE);
            else onLoadMore();
          }}
        >
          {loadingMore ? "Cargando…" : "Ver más"}
        </Button>
      )}
      {!canUndo && anything && <p className="text-xs text-muted-foreground">Solo el dueño de la startup puede deshacer cargas.</p>}
    </section>
  );
}
