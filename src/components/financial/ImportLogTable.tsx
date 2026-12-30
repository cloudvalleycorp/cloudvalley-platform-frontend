import { useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { groupRowErrors, type ImportLogEntry } from "@/lib/financialData";
import { loadOriginLabel } from "@/lib/loadOrigin";
import { EmptyState } from "@/components/EmptyState";

// El historial puede tener decenas de entradas (una por sync/carga) sin
// ningún tope visual — mismo patrón de truncar+expandir ya usado en
// RisksOpportunitiesSection.tsx del Dashboard.
const MAX_VISIBLE = 8;

export function ImportLogTable({ logs, emptyLabel }: { logs: ImportLogEntry[]; emptyLabel: string }) {
  const [expanded, setExpanded] = useState(false);
  if (logs.length === 0) {
    return <EmptyState title={emptyLabel} />;
  }
  const visibleLogs = expanded ? logs : logs.slice(0, MAX_VISIBLE);
  return (
    <div className="space-y-2">
      {visibleLogs.map((log) => {
        const failed = log.status === "error" || (log.rows_processed === 0 && log.rows_rejected > 0);
        const hasErrors = log.rows_rejected > 0;
        const grouped = groupRowErrors(log.row_errors);
        return (
          <div
            key={log.import_log_id}
            className={`border rounded-btn p-4 bg-surface-card ${failed ? "border-danger-border" : "border-border"}`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium">{log.period}</span>
                  <span className="text-xs text-text-secondary uppercase tracking-normal">{log.source_type}</span>
                </div>
                <div className="text-xs text-text-secondary mt-1">
                  {new Date(log.started_at).toLocaleString("es-AR")} · {loadOriginLabel(log.triggered_by)}
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-xs shrink-0 ${hasErrors ? "text-danger" : "text-text-secondary"}`}
              >
                {hasErrors ? <AlertCircle size={12} strokeWidth={1.5} /> : <CheckCircle2 size={12} strokeWidth={1.5} />}
                {failed
                  ? "No se pudo procesar nada"
                  : `${log.rows_processed} guardado${log.rows_processed === 1 ? "" : "s"}`}
                {hasErrors && !failed && ` · ${log.rows_rejected} rechazado${log.rows_rejected === 1 ? "" : "s"}`}
              </span>
            </div>
            {grouped.length > 0 && (
              <ul className="mt-3 pt-3 border-t border-border space-y-2">
                {grouped.map((g, i) => (
                  <li key={i} className="text-xs text-danger">
                    <span className="font-medium">{g.field}</span>: {g.reason}
                    {g.count > 1 && (
                      <span className="text-text-secondary">
                        {" "}
                        (afecta {g.count} fila{g.count === 1 ? "" : "s"}
                        {g.rows.length > 0 && `, ej. ${g.rows.join(", ")}${g.count > g.rows.length ? "…" : ""}`})
                      </span>
                    )}
                    {g.count === 1 && g.rows.length > 0 && (
                      <span className="text-text-secondary"> (fila {g.rows[0]})</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      {logs.length > MAX_VISIBLE && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex min-h-6 items-center text-xs text-text hover:underline"
        >
          {expanded ? "Ver menos" : `Ver los ${logs.length - MAX_VISIBLE} restantes`}
        </button>
      )}
    </div>
  );
}
