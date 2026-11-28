import { googleSheetUrl } from "@/lib/safeUrl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  PRESERVED_REASON_LABEL,
  REVIEW_REASON_LABEL,
  type ResyncResponse,
  type SyncTarget,
} from "@/lib/workbookSync";
import { userText } from "@/lib/apiErrors";
import { QUIET_STATES, STATE_PILL, googleKindLine, lastResultLine, monthYear, scheduleLine, type TargetState } from "@/lib/sources";
import type { ResyncOutcome } from "@/hooks/useSources";
import { KindLine, SourceCard, StatusPill } from "@/components/sources/SourceBits";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("es-AR")} ${n === 1 ? one : many}`;

// Lo que pasó en una actualización, solo los bloques que traen algo.
export function ResyncResultPanel({ result, nameOf, onDismiss, onReanalyze }: { result: ResyncResponse; nameOf: (id: string) => string; onDismiss: () => void; onReanalyze?: () => void }) {
  if (result.status === "unchanged") {
    return (
      <div role="status" className="space-y-2 rounded-lg bg-surface p-3.5 text-sm">
        <p>La planilla no cambió desde la última revisión.</p>
        <Button type="button" variant="ghost" onClick={onDismiss} className="min-h-11 px-2">Cerrar</Button>
      </div>
    );
  }
  const s = result.summary ?? { created: 0, updated: 0, unchanged: 0 };
  const preserved = result.manual_value_preserved ?? [];
  const partial = result.skipped_partial ?? [];
  const cleared = result.cleared_in_source ?? [];
  const failed = result.failed_datasets ?? [];
  const notResyncable = result.not_resyncable_total ?? (result.not_resyncable ?? []).length;
  const name = (id: string, period: string) => `${nameOf(id)} de ${monthYear(period)}`;
  const blocks: { key: string; title: string; lines?: string[]; action?: ReactNode }[] = [];
  if (preserved.length > 0)
    blocks.push({
      key: "preserved",
      title: `Dejamos ${plural(result.manual_value_preserved_total ?? preserved.length, "valor", "valores")} como estaba${(result.manual_value_preserved_total ?? preserved.length) === 1 ? "" : "n"}`,
      lines: preserved.map((p) => `${name(p.metric_id, p.period)}: ${PRESERVED_REASON_LABEL[p.reason] ?? "ya tenía otro valor"}${p.current_value != null ? ` (hoy ${p.current_value.toLocaleString("es-AR")}${p.value_in_sheet != null ? `, la planilla dice ${p.value_in_sheet.toLocaleString("es-AR")}` : ""})` : ""}`),
    });
  if (partial.length > 0)
    blocks.push({
      key: "partial",
      title: partial.length === 1 ? `${monthYear(partial[0].period)} todavía está incompleto` : `${partial.length} períodos todavía están incompletos`,
      lines: ["No los cargamos. Los revisamos de nuevo en la próxima actualización."],
    });
  if (cleared.length > 0)
    blocks.push({
      key: "cleared",
      title: `${plural(result.cleared_in_source_total ?? cleared.length, "celda quedó vacía", "celdas quedaron vacías")} en la planilla`,
      lines: ["No borramos nada. Si quieres quitar algún valor, elimínalo desde Métricas."],
    });
  if (failed.length > 0)
    blocks.push({
      key: "failed",
      title: failed.length === 1 ? `No pudimos actualizar el listado de la hoja «${failed[0].sheet}»` : `No pudimos actualizar ${failed.length} listados`,
      lines: [...failed.map((f) => f.message), "Lo reintentamos en la próxima actualización. También puedes probar de nuevo ahora."],
    });
  if (notResyncable > 0 || (result.unanchored_regions_ignored ?? 0) > 0) {
    const n = Math.max(notResyncable, result.unanchored_regions_ignored ?? 0);
    blocks.push({
      key: "not-resyncable",
      title: `${plural(n, "bloque de la planilla no se incluye", "bloques de la planilla no se incluyen")} en las actualizaciones`,
      lines: ["Vuelve a analizar la planilla para sumarlos."],
      action: onReanalyze ? (
        <Button type="button" variant="outline" onClick={onReanalyze} className="mt-1.5 min-h-11 self-start">Volver a analizar</Button>
      ) : undefined,
    });
  }
  return (
    <div role="status" className="space-y-3 rounded-lg bg-surface p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium">Qué pasó en esta actualización</p>
          <p className="mt-1">
            {plural(s.created, "valor nuevo", "valores nuevos")}
            {s.updated > 0 && `, ${plural(s.updated, "corregido", "corregidos")}`}
            {s.unchanged > 0 && `. ${plural(s.unchanged, "sin cambios", "sin cambios")}`}.
          </p>
        </div>
        <Button type="button" variant="ghost" onClick={onDismiss} className="min-h-11 shrink-0 px-2">Cerrar</Button>
      </div>
      {blocks.map((b) => (
        <div key={b.key} className="flex flex-col gap-1 border-t border-border/60 pt-3">
          <p className="font-medium">{b.title}</p>
          {b.lines?.map((l) => (
            <p key={l} className="break-words text-muted-foreground">{l}</p>
          ))}
          {b.action}
        </div>
      ))}
    </div>
  );
}

type Props = {
  target: SyncTarget;
  state: TargetState;
  canAct: boolean;
  busy: boolean;
  outcome?: ResyncOutcome;
  nameOf: (id: string) => string;
  highlighted?: boolean;
  extraActions?: ReactNode;
  onResync: () => void;
  onSchedule: () => void;
  onPause: () => void;
  onResume: () => void;
  onReview: () => void;
  onReconnect: () => void;
  onReanalyze: () => void;
  onHistory: () => void;
  onDismissOutcome: () => void;
};

const OUTCOME_EXTRA: Record<string, string> = {
  resync_not_available: "Para actualizar esta planilla, vuelve a analizarla y confírmala una vez.",
};

export function GoogleTargetCard(p: Props) {
  const { target: t, state } = p;
  const pill = STATE_PILL[state];
  const title = t.file_name ?? "Planilla de Google";
  // Los botones se repiten en cada tarjeta: el nombre accesible dice de qué planilla es.
  const lbl = (text: string) => `${text}: ${title}`;
  const attention = state === "needs_review" || state === "reanalyze" ? "warn" : state === "reconnect" || state === "error" ? "bad" : undefined;
  const errorOutcome = p.outcome?.kind === "error" ? p.outcome : null;
  const resultOutcome = p.outcome?.kind === "result" && p.outcome.result.status !== "needs_review" ? p.outcome.result : null;
  const backendError = userText(t.last_sync_error);

  let body: ReactNode;
  if (state === "needs_review") {
    body = (
      <div className="space-y-1 text-sm">
        <p>Cambió la estructura de esta planilla. No actualizamos nada hasta que lo revises; tus valores actuales quedan como están.</p>
        {t.review?.reason && <p className="text-muted-foreground">{REVIEW_REASON_LABEL[t.review.reason] ?? t.review.message}.</p>}
      </div>
    );
  } else if (state === "reconnect") {
    body = <p className="text-sm">Perdimos el acceso a esta planilla. Reconecta la cuenta y la actualización sigue.</p>;
  } else if (state === "reanalyze") {
    body = <p className="text-sm">Para mantener esta planilla al día, vuelve a analizarla y confírmala una vez.</p>;
  } else if (state === "paused") {
    body = <p className="text-sm">{backendError ?? "Pausaste la actualización automática."} Tus valores cargados siguen en Métricas.</p>;
  } else if (state === "error") {
    body = <p className="text-sm">{backendError ?? "No pudimos leer la planilla."}</p>;
  } else if (state === "unscheduled") {
    body = (
      <div className="space-y-1 text-sm">
        <p className="text-muted-foreground">{lastResultLine(t)}</p>
        <p>La actualización automática está activa pero no tiene próxima fecha. Guarda la frecuencia otra vez para activarla.</p>
      </div>
    );
  } else if (state === "stale") {
    body = (
      <div className="space-y-1 text-sm">
        <p>{lastResultLine(t)} Hace más de una semana que no se lee.</p>
        <p className="text-muted-foreground">{scheduleLine(t)}</p>
      </div>
    );
  } else {
    body = (
      <div className="space-y-1 text-sm">
        <p className="text-muted-foreground">{lastResultLine(t)}</p>
        <p>{scheduleLine(t)}</p>
      </div>
    );
  }

  const resyncBtn = (
    <Button type="button" variant="outline" onClick={p.onResync} disabled={p.busy} className="min-h-11" aria-label={lbl(p.busy ? "Actualizando" : "Actualizar ahora")}>
      {p.busy ? "Actualizando…" : "Actualizar ahora"}
    </Button>
  );
  const historyBtn = (
    <Button type="button" variant="ghost" onClick={p.onHistory} className="min-h-11" aria-label={lbl("Ver historial")}>Ver historial</Button>
  );
  const scheduleBtn = (
    <Button type="button" variant="ghost" onClick={p.onSchedule} className="min-h-11" aria-label={lbl(t.sync_frequency === "manual" ? "Programar" : "Cambiar frecuencia")}>
      {t.sync_frequency === "manual" ? "Programar" : "Cambiar frecuencia"}
    </Button>
  );
  let actions: ReactNode = null;
  if (p.canAct) {
    if (state === "needs_review") {
      actions = (
        <>
          <Button type="button" onClick={p.onReview} className="min-h-11" aria-label={lbl("Revisar cambios")}>Revisar cambios</Button>
          <Button type="button" variant="ghost" asChild className="min-h-11">
            <a href={googleSheetUrl(t.spreadsheet_id)} target="_blank" rel="noopener noreferrer" aria-label={lbl("Abrir en Google")}>Abrir en Google</a>
          </Button>
        </>
      );
    } else if (state === "reconnect") {
      actions = (
        <>
          <Button type="button" onClick={p.onReconnect} className="min-h-11" aria-label={lbl("Reconectar cuenta")}>Reconectar cuenta</Button>
          {historyBtn}
        </>
      );
    } else if (state === "reanalyze") {
      actions = (
        <>
          <Button type="button" onClick={p.onReanalyze} className="min-h-11" aria-label={lbl("Volver a analizar")}>Volver a analizar</Button>
          {historyBtn}
        </>
      );
    } else if (state === "paused") {
      actions = (
        <>
          <Button type="button" onClick={p.onResume} disabled={p.busy} className="min-h-11" aria-label={lbl("Reanudar")}>Reanudar</Button>
          {resyncBtn}
          {historyBtn}
        </>
      );
    } else if (state === "unscheduled") {
      actions = (
        <>
          <Button type="button" onClick={p.onSchedule} className="min-h-11" aria-label={lbl("Reactivar la actualización")}>Reactivar la actualización</Button>
          {resyncBtn}
          {historyBtn}
        </>
      );
    } else {
      actions = (
        <>
          {resyncBtn}
          {scheduleBtn}
          {state === "scheduled" && (
            <Button type="button" variant="ghost" onClick={p.onPause} disabled={p.busy} className="min-h-11" aria-label={lbl("Pausar")}>Pausar</Button>
          )}
          {historyBtn}
        </>
      );
    }
    actions = (
      <>
        {actions}
        {p.extraActions}
      </>
    );
  } else {
    actions = historyBtn;
  }

  return (
    <SourceCard
      id={`target-${t.target_id}`}
      title={title}
      badges={<KindLine>{googleKindLine(t)}</KindLine>}
      pill={QUIET_STATES.includes(state) ? undefined : <StatusPill tone={pill.tone}>{pill.label}</StatusPill>}
      attention={attention}
      highlighted={p.highlighted}
      actions={actions}
    >
      {body}
      {errorOutcome && (
        <div role="alert" className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive-dark">
          <p>{OUTCOME_EXTRA[errorOutcome.code] ?? userText(errorOutcome.message)}</p>
          <div className="flex flex-wrap gap-2">
            {errorOutcome.code === "resync_not_available" ? (
              <Button type="button" variant="outline" onClick={p.onReanalyze} className="min-h-11">Volver a analizar</Button>
            ) : (
              <Button type="button" variant="outline" onClick={p.onResync} disabled={p.busy} className="min-h-11">Probar de nuevo</Button>
            )}
            <Button type="button" variant="ghost" onClick={p.onDismissOutcome} className="min-h-11">Cerrar</Button>
          </div>
        </div>
      )}
      {resultOutcome && <ResyncResultPanel result={resultOutcome} nameOf={p.nameOf} onDismiss={p.onDismissOutcome} onReanalyze={p.onReanalyze} />}
    </SourceCard>
  );
}
