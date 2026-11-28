import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { undoWorkbookImport, WorkbookApiError, type UndoNotReverted, type UndoSkipped, type UndoWorkbookResponse } from "@/lib/workbookAnalysis";
import { formatNumber } from "@/lib/workbookDecisions";
import { monthYear } from "@/lib/sources";

type Props = {
  companyId: string;
  importLogId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Se llama cuando el deshacer terminó (total o parcial) para que la pantalla refresque sus datos.
  onUndone?: (result: UndoWorkbookResponse) => void;
  nameOf?: (metricId: string) => string;
  // Una actualización de una planilla no es lo mismo que una carga: el texto cambia y avisa de la próxima.
  kind?: "load" | "update";
};

type Phase =
  | { name: "loading" }
  | { name: "preview"; preview: UndoWorkbookResponse }
  | { name: "undoing"; preview: UndoWorkbookResponse }
  | { name: "done"; result: UndoWorkbookResponse }
  | { name: "error"; message: string; retry: "preview" | "undo"; preview?: UndoWorkbookResponse };

const SKIP_REASON: Record<string, string> = {
  modified_after_import: "lo cambiaste después de la carga",
  deleted_after_import: "lo eliminaste después de la carga",
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("es-AR")} ${n === 1 ? one : many}`;

// Lo que el deshacer deja como está, dicho en lenguaje del founder.
function keptLines(items: UndoNotReverted[]): string[] {
  const count = (kind: string) => items.filter((i) => i.kind === kind).length;
  const lines: string[] = [];
  const metrics = count("calculated_metric");
  if (metrics > 0) lines.push(`${plural(metrics, "métrica creada por la carga", "métricas creadas por la carga")}, que se mantienen en Métricas`);
  if (count("report_status") > 0) lines.push("el estado de los períodos, que sigue como reportado");
  if (count("raw_rows") > 0 || count("dataset_connection") > 0) lines.push("los listados guardados y su fuente");
  return lines;
}

function SkippedList({ items, total, nameOf }: { items: UndoSkipped[]; total: number; nameOf?: (id: string) => string }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2 rounded-lg border border-border bg-surface p-3">
      <p className="text-sm font-medium">
        {plural(total, "valor se queda", "valores se quedan")} {total === 1 ? "como está" : "como están"}
      </p>
      <ul className="space-y-1 text-sm text-muted-foreground">
        {items.map((s, i) => (
          <li key={`${s.metric_id}-${s.period}-${i}`} className="break-words">
            {s.metric_id ? (nameOf?.(s.metric_id) ?? s.metric_id) : "Valor"}
            {s.period ? ` de ${monthYear(s.period)}` : ""}: {SKIP_REASON[s.reason] ?? "cambió después de la carga"}
            {s.current_value != null ? ` (hoy ${formatNumber(s.current_value)})` : ""}
          </li>
        ))}
      </ul>
      {total > items.length && <p className="text-xs text-muted-foreground">Y {(total - items.length).toLocaleString("es-AR")} más.</p>}
    </div>
  );
}

export function UndoImportDialog({ companyId, importLogId, open, onOpenChange, onUndone, nameOf, kind = "load" }: Props) {
  const update = kind === "update";
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const seq = useRef(0);

  const loadPreview = useCallback(async () => {
    const mine = ++seq.current;
    setPhase({ name: "loading" });
    try {
      const preview = await undoWorkbookImport({ company_id: companyId, import_log_id: importLogId, dry_run: true });
      if (mine !== seq.current) return;
      // Una carga ya deshecha devuelve el resultado guardado: se muestra tal cual, sin pedir confirmar otra vez.
      setPhase(preview.idempotent && preview.status === "undone" ? { name: "done", result: preview } : { name: "preview", preview });
    } catch (err) {
      if (mine !== seq.current) return;
      setPhase({ name: "error", retry: "preview", message: err instanceof WorkbookApiError ? err.message : "No pudimos revisar qué se puede deshacer. Prueba de nuevo." });
    }
  }, [companyId, importLogId]);

  useEffect(() => {
    if (open) void loadPreview();
    else seq.current += 1;
  }, [open, loadPreview]);

  const confirm = async (preview: UndoWorkbookResponse) => {
    const mine = ++seq.current;
    setPhase({ name: "undoing", preview });
    try {
      const result = await undoWorkbookImport({ company_id: companyId, import_log_id: importLogId });
      if (mine !== seq.current) return;
      setPhase({ name: "done", result });
      onUndone?.(result);
    } catch (err) {
      if (mine !== seq.current) return;
      setPhase({
        name: "error",
        retry: "undo",
        preview,
        message: err instanceof WorkbookApiError ? err.message : "No pudimos deshacer la carga. Lo que ya se revirtió no se repite: prueba de nuevo.",
      });
    }
  };

  const busy = phase.name === "loading" || phase.name === "undoing";
  const body = phase.name === "preview" || phase.name === "undoing" ? phase.preview : phase.name === "done" ? phase.result : null;
  const kept = body ? keptLines(body.not_reverted) : [];

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {phase.name === "done"
              ? phase.result.status === "partial"
                ? `${update ? "Actualización deshecha" : "Carga deshecha"} en parte`
                : update ? "Actualización deshecha" : "Carga deshecha"
              : update ? "Deshacer esta actualización" : "Deshacer esta carga"}
          </DialogTitle>
          <DialogDescription>
            {phase.name === "done"
              ? "Esto fue lo que pasó con los valores de la planilla."
              : update
                ? "Vuelves a los valores que tenías antes de esta actualización."
                : "Vuelves a los valores que tenías antes de cargar esta planilla."}
          </DialogDescription>
        </DialogHeader>

        <div aria-live="polite" className="space-y-3 text-sm">
          {phase.name === "loading" && <p className="text-muted-foreground">Calculando qué vuelve atrás…</p>}
          {phase.name === "error" && (
            <p role="alert" className="rounded-lg border border-destructive bg-destructive/5 p-3 text-destructive-dark">
              {phase.message}
            </p>
          )}
          {body && (
            <>
              <p>
                {phase.name === "done" ? "Se restauraron" : "Se van a restaurar"} <strong>{plural(body.restored, "valor", "valores")}</strong> que tenías antes
                {" y "}
                {phase.name === "done" ? "se eliminaron" : "se van a eliminar"} <strong>{plural(body.deleted, "valor nuevo", "valores nuevos")}</strong>.
              </p>
              <SkippedList items={body.skipped} total={body.skipped_total} nameOf={nameOf} />
              {kept.length > 0 && (
                <div className="space-y-1">
                  <p className="font-medium">No cambia</p>
                  <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
                    {kept.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </div>
              )}
              {update && phase.name !== "done" && (
                <p className="rounded-lg border border-border bg-surface p-3 text-muted-foreground">
                  La próxima actualización de esta planilla puede volver a traer estos valores. Si no quieres que pase, pausa la actualización automática de la planilla.
                </p>
              )}
              {phase.name === "done" && phase.result.remaining_total > 0 && (
                <p role="status" className="rounded-lg border border-warning bg-warning/10 p-3">
                  Quedan {plural(phase.result.remaining_total, "valor", "valores")} por revertir. Vuelve a deshacer la carga para completarlos.
                </p>
              )}
            </>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          {phase.name === "done" ? (
            <>
              {phase.result.remaining_total > 0 && (
                <Button type="button" variant="outline" onClick={() => void loadPreview()} className="min-h-11">
                  Seguir deshaciendo
                </Button>
              )}
              <Button type="button" onClick={() => onOpenChange(false)} className="min-h-11">
                Cerrar
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy} className="min-h-11">
                Cancelar
              </Button>
              {phase.name === "error" ? (
                <Button type="button" onClick={() => (phase.retry === "undo" && phase.preview ? void confirm(phase.preview) : void loadPreview())} className="min-h-11">
                  Probar de nuevo
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  disabled={phase.name !== "preview"}
                  onClick={() => (phase.name === "preview" ? void confirm(phase.preview) : undefined)}
                  className="min-h-11"
                >
                  {phase.name === "undoing" ? "Deshaciendo…" : update ? "Deshacer actualización" : "Deshacer carga"}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
