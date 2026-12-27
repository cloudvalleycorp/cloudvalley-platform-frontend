import { hasOwn } from "@/lib/hasOwn";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ds";
import { cn } from "@/lib/utils";
import type { ConfirmWorkbookResponse } from "@/lib/workbookAnalysis";
import { normalizeSkippedReason } from "@/lib/workbookReasons";
import { formatNumber, periodLabel } from "@/lib/workbookDecisions";

export const SKIP_REASONS: Record<string, string> = {
  no_assigned_kpi: "Sin métrica asignada",
  total_row: "Es un total, se excluye para no contar doble",
  no_destination: "Sin métrica asignada",
  excluded_period: "Lo dejaste afuera",
};
// Un código interno que no conocemos no se muestra tal cual: se dice qué pasa con el dato.
const skipReason = (raw: unknown) => {
  if (typeof raw !== "string") return "No se carga";
  const r = normalizeSkippedReason(raw);
  if (hasOwn(SKIP_REASONS, r)) return SKIP_REASONS[r];
  return /^[a-z0-9_]+$/.test(r) ? "No se carga" : r;
};

type Skipped = { label?: string; reason?: unknown; finding_id?: string; period?: string };

const fmt = formatNumber;

function Stat({ label, value, tone }: { label: string; value: number; tone?: "warn" }) {
  return (
    <div className={cn("rounded-card border bg-surface-card p-4", tone === "warn" && value > 0 ? "border-warning-border bg-warning-subtle" : "border-border")}>
      <p className="text-base text-text-secondary">{label}</p>
      <p className="mt-1 text-lg font-medium tabular-nums">{value.toLocaleString("es-AR")}</p>
    </div>
  );
}

type Props = {
  result: ConfirmWorkbookResponse;
  nameOf: (metricId: string) => string;
  busy: boolean;
  onBack?: () => void;
  onSave: () => void;
  // Qué hacer con los meses incompletos que pisarían un valor ya cargado.
  onResolvePartial?: (mode: "keep" | "replace") => void;
  // Lleva el foco al título del resumen al aparecer (después de resolver meses incompletos desde él).
  focusOnMount?: boolean;
  onFocused?: () => void;
};

// Vista previa (dry_run): nada se guardó todavía.
export function SummaryStep({ result, nameOf, busy, onBack, onSave, onResolvePartial, focusOnMount, onFocused }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusOnMount) return;
    headingRef.current?.focus();
    onFocused?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const partials = result.partial_overwrites ?? [];
  const rec = result.summary.records;
  // Un mes parcial ya se explica arriba, con su propia decisión: no se repite en esta tabla.
  const partialKeys = new Set(partials.map((p) => `${p.metric_id}|${p.period}`));
  const overwritten = (result.overwritten ?? []).filter((o) => !partialKeys.has(`${o.metric_id}|${o.period}`));
  const overwrittenTotal = Math.max(0, (result.overwritten_total ?? (result.overwritten ?? []).length) - ((result.overwritten ?? []).length - overwritten.length));
  const skipped = (result.skipped ?? []) as Skipped[];
  const skippedTotal = result.skipped_total ?? skipped.length;
  const datasets = result.datasets ?? [];
  const metricsToCreate = typeof result.summary.metrics_to_create === "number" ? result.summary.metrics_to_create : 0;
  const nothingToSave = rec.total === 0 && datasets.length === 0 && metricsToCreate === 0 && partials.length === 0;

  return (
    <div className="space-y-5">
      {!result.synthetic && (
      <p role="status" className="sr-only">
        {`Resumen listo: ${rec.created} ${rec.created === 1 ? "valor nuevo" : "valores nuevos"} y ${rec.updated} que ${rec.updated === 1 ? "cambia" : "cambian"}.`}
      </p>
      )}
      <div>
        <h3 ref={headingRef} tabIndex={-1} className="text-lg font-medium outline-none">Esto se va a guardar</h3>
        <p className="text-base text-text-secondary">Todavía no guardamos nada. Si está bien, guarda la planilla.</p>
      </div>
      {partials.length > 0 && (
        <section role="alert" className="overflow-hidden rounded-card border border-warning-border bg-surface-card">
          <div className="space-y-1 bg-warning-subtle p-4">
            <h3 className="text-md font-medium">
              {partials.length === 1 ? "Un mes incompleto reemplazaría un valor ya cargado" : `${partials.length} meses incompletos reemplazarían valores ya cargados`}
            </h3>
            <p className="text-base text-text-secondary">
              Estos meses tienen menos datos que los demás o todavía no terminaron. Elige si conservas lo que ya tenías o si los reemplazas.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-base">
              <thead>
                <tr className="text-left text-text-secondary">
                  <th scope="col" className="px-4 py-2 font-medium">Métrica y mes</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Ya cargado</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Planilla</th>
                </tr>
              </thead>
              <tbody>
                {partials.map((o, i) => (
                  <tr key={`${o.metric_id}-${o.period}-${i}`} className="border-t border-border">
                    <td className="break-words px-4 py-2">{nameOf(o.metric_id)}, {periodLabel(o.period)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(o.previous)}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{fmt(o.new)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {onResolvePartial && (
            <div className="flex flex-wrap gap-2 border-t border-border p-4">
              <Button variant="secondary" type="button" onClick={() => onResolvePartial("keep")} disabled={busy}>
                Conservar lo que ya tenía
              </Button>
              <Button type="button" variant="secondary" onClick={() => onResolvePartial("replace")} disabled={busy}>
                Reemplazar con la planilla
              </Button>
            </div>
          )}
        </section>
      )}
      {!result.synthetic && (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Valores nuevos" value={rec.created} />
        <Stat label="Valores que cambian" value={rec.updated} tone="warn" />
        <Stat label="Sin cambios" value={rec.unchanged} />
        <Stat label="No se cargan" value={skippedTotal} />
        {metricsToCreate > 0 && <Stat label="Cálculos nuevos" value={metricsToCreate} />}
      </div>
      )}

      {datasets.length > 0 && (
        <section className="rounded-card border border-border bg-surface-card p-4">
          <h3 className="text-md font-medium">Listados que se guardan</h3>
          <ul className="mt-2 space-y-1 text-base">
            {datasets.map((d) => (
              <li key={d.finding_id} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{d.sheet} ({d.range})</span>
                <span className="text-text-secondary tabular-nums">{(d.rows ?? 0).toLocaleString("es-AR")} filas</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {overwrittenTotal > 0 && (
        <section className="overflow-hidden rounded-card border border-warning-border bg-surface-card">
          <div className="bg-warning-subtle p-4">
            <h3 className="text-md font-medium">Valores que se van a reemplazar</h3>
            <p className="text-base text-text-secondary">Ya tenías estos datos cargados. Si sigues, quedan los de la planilla.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-base">
              <thead>
                <tr className="text-left text-text-secondary">
                  <th scope="col" className="px-4 py-2 font-medium">Métrica y mes</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Antes</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Ahora</th>
                  <th scope="col" className="px-4 py-2 font-medium">Celda</th>
                </tr>
              </thead>
              <tbody>
                {overwritten.map((o, i) => (
                  <tr key={`${o.metric_id}-${o.period}-${i}`} className="border-t border-border">
                    <td className="break-words px-4 py-2">{nameOf(o.metric_id)}, {periodLabel(o.period)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-text-secondary">{fmt(o.previous)}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{fmt(o.new)}</td>
                    <td className="px-4 py-2 text-text-secondary">{o.cell ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {overwrittenTotal > overwritten.length && (
            <p className="border-t border-border p-3 text-base text-text-secondary">
              Mostramos {overwritten.length} de {overwrittenTotal.toLocaleString("es-AR")} valores que cambian.
            </p>
          )}
        </section>
      )}

      {skippedTotal > 0 && (
        <section className="rounded-card border border-border bg-surface-card p-4">
          <h3 className="text-md font-medium">No se cargan</h3>
          <ul className="mt-2 space-y-2 text-base">
            {skipped.map((s, i) => (
              <li key={`${s.finding_id}-${s.label}-${i}`} className="flex justify-between gap-3 border-t border-border pt-2 first:border-t-0 first:pt-0">
                <span className="min-w-0 break-words">{s.label ?? "Dato"}{s.period ? `, ${periodLabel(s.period)}` : ""}</span>
                <span className="shrink-0 text-right text-text-secondary">{skipReason(s.reason)}</span>
              </li>
            ))}
          </ul>
          {skippedTotal > skipped.length && <p className="mt-2 text-base text-text-secondary">Y {skippedTotal - skipped.length} más.</p>}
        </section>
      )}

      {(result.notes ?? []).length > 0 && (
        <section className="rounded-card border border-border bg-surface-card p-4 text-base text-text-secondary">
          {(result.notes ?? []).map((n) => (
            <p key={n}>{n}</p>
          ))}
        </section>
      )}

      {nothingToSave && (
        <p role="status" className="rounded-card border border-warning-border bg-warning-subtle p-4 text-base">
          Con estas decisiones no se guarda nada. Vuelve a revisar y asigna una métrica o elige un cálculo.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {onBack ? (
          <Button type="button" variant="secondary" onClick={onBack} disabled={busy}>
            Volver a revisar
          </Button>
        ) : (
          <span />
        )}
        <Button variant="primary" type="button" onClick={onSave} disabled={busy || nothingToSave || partials.length > 0} className="h-auto whitespace-normal py-2">
          {busy ? "Guardando…" : overwrittenTotal > 0 ? `Guardar y reemplazar ${overwrittenTotal.toLocaleString("es-AR")} ${overwrittenTotal === 1 ? "valor" : "valores"}` : "Guardar planilla"}
        </Button>
      </div>
    </div>
  );
}
