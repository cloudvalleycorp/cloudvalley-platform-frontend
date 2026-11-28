import { googleSheetUrl } from "@/lib/safeUrl";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { REVIEW_REASON_LABEL, type ReviewDiffItem, type SyncTarget } from "@/lib/workbookSync";
import { StatusPill } from "@/components/sources/SourceBits";

// Qué hacer según por qué quedó en revisión: siempre un paso concreto.
const WHAT_TO_DO: Record<string, string> = {
  labels_changed: "Si los nombres nuevos son correctos, vuelve a analizar la planilla y confirma cómo se cargan. Si fue un error, corregilos en Google y revisa de nuevo.",
  period_format_changed: "Cambió cómo la planilla escribe los períodos. Vuelve a analizar y confirma el formato.",
  columns_changed: "Cambiaron las columnas del listado. Vuelve a analizar para asociar las columnas nuevas.",
  anchor_moved: "El bloque de datos se movió de lugar. Si fue a propósito, vuelve a analizar. Si no, devuélvelo a su lugar y revisa de nuevo.",
  anchor_missing: "No encontramos el bloque de datos. Si lo borraste sin querer, restáuralo desde el historial de versiones de Google y revisa de nuevo. Si ya no lo necesitas, vuelve a analizar.",
  ambiguous_anchor: "Ahora hay más de un bloque que podría ser el de siempre. Vuelve a analizar y elige cuál usar.",
  period_missing: "Un período que ya estaba cargado desapareció. Si fue a propósito, vuelve a analizar. Si no, restáuralo en Google y revisa de nuevo.",
  period_moved: "Los períodos cambiaron de lugar. Si fue a propósito, vuelve a analizar. Si no, devolvelos a su lugar y revisa de nuevo.",
  rows_dropped: "El listado perdió bastantes filas. Si es lo esperado, vuelve a analizar para confirmarlo. Si no, restaura las filas en Google y revisa de nuevo.",
  empty_listing: "El listado quedó vacío. Si se vació sin querer, restáuralo desde el historial de versiones de Google y revisa de nuevo.",
  empty_workbook: "La planilla quedó vacía. Si se vació sin querer, restáuralo desde el historial de versiones de Google y revisa de nuevo.",
  magnitude_changed: "Los valores nuevos son mucho más grandes o más chicos que los cargados. Puede ser un cambio de unidades o de moneda. Si es correcto, vuelve a analizar: vas a ver el antes y el ahora antes de guardar.",
  plan_failed: "No pudimos armar la actualización con la estructura nueva. Vuelve a analizar la planilla para confirmarla de nuevo.",
};

// Los cambios, agrupados por hoja.
function groupDiff(diff: ReviewDiffItem[]): [string, ReviewDiffItem[]][] {
  const map = new Map<string, ReviewDiffItem[]>();
  for (const d of diff) map.set(d.sheet, [...(map.get(d.sheet) ?? []), d]);
  return Array.from(map.entries());
}

export function ReviewSheet({
  target,
  open,
  busy,
  resolvedNote,
  onOpenChange,
  onReanalyze,
  onRecheck,
}: {
  target: SyncTarget | null;
  open: boolean;
  busy: boolean;
  resolvedNote?: string | null;
  onOpenChange: (open: boolean) => void;
  onReanalyze: () => void;
  onRecheck: () => void;
}) {
  if (!target) return null;
  const review = target.review;
  const groups = groupDiff(review?.diff ?? []);
  const more = (review?.diff_total ?? 0) - (review?.diff.length ?? 0);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader className="space-y-2 text-left">
          <StatusPill tone="warn">Necesita tu revisión</StatusPill>
          <SheetTitle className="text-xl font-medium leading-snug">Cambió la estructura de «{target.file_name ?? "tu planilla"}»</SheetTitle>
          <SheetDescription>
            Hasta que lo revises no actualizamos nada, así no cargamos datos en el lugar equivocado. Tus valores actuales quedan como están.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-5">
          {resolvedNote && <p role="status" className="rounded-lg bg-surface p-3 text-sm">{resolvedNote}</p>}
          {review?.reason && <p className="text-sm font-medium">{REVIEW_REASON_LABEL[review.reason] ?? review.message}</p>}

          {groups.map(([sheet, items]) => (
            <section key={sheet} className="space-y-2">
              <h3 className="text-[0.6875rem] font-semibold uppercase tracking-wide text-muted-foreground">Hoja «{sheet}»</h3>
              {items.map((d, i) => (
                <div key={`${d.change}-${i}`} className="space-y-1 rounded-lg border border-border p-3 text-sm">
                  <p className="font-medium">{d.message}</p>
                  {d.added && d.added.length > 0 && <p className="text-success-dark">Agregadas: {d.added.map((a) => `«${a}»`).join(", ")}</p>}
                  {d.removed && d.removed.length > 0 && <p className="text-destructive-dark">Quitadas: {d.removed.map((a) => `«${a}»`).join(", ")}</p>}
                  {d.detail && <p className="text-muted-foreground">{d.detail}</p>}
                </div>
              ))}
            </section>
          ))}
          {more > 0 && <p className="text-sm text-muted-foreground">Y {more} {more === 1 ? "cambio más" : "cambios más"}.</p>}

          <div className="space-y-1 rounded-lg bg-surface p-4">
            <p className="text-sm font-medium">Qué hacer</p>
            <p className="text-sm leading-relaxed">{WHAT_TO_DO[review?.reason ?? ""] ?? "Vuelve a analizar la planilla para confirmar cómo se carga."}</p>
          </div>

          <div className="flex flex-col gap-2.5">
            <Button type="button" onClick={onReanalyze} className="min-h-11 w-full">Volver a analizar la planilla</Button>
            <Button type="button" variant="outline" onClick={onRecheck} disabled={busy} className="min-h-11 w-full">
              {busy ? "Revisando…" : "Ya la arreglé, revisar de nuevo"}
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" asChild className="min-h-11 flex-1">
                <a href={googleSheetUrl(target.spreadsheet_id)} target="_blank" rel="noopener noreferrer">Abrir en Google</a>
              </Button>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="min-h-11 flex-1">Cerrar</Button>
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
