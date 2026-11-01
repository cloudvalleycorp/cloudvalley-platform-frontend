import { backendMessage } from "@/lib/apiErrors";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FormActions } from "@/components/FormActions";
import { FormField } from "@/components/FormField";
import { EmptyState } from "@/components/EmptyState";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Sparkles, AlertTriangle, Combine } from "lucide-react";
import { QuerySummary } from "@/components/metrics/query-builder/QuerySummary";
import { handleMembershipError } from "@/lib/membership";
import { normalizeCategory, slugify } from "@/hooks/useMetricPropertyForm";
import { UPSERT_FINANCIAL_METRIC_DEFINITION_URL } from "@/lib/financialReports";
import { findPossibleDuplicates } from "@/lib/metricSimilarity";
import { wrapInArithmetic } from "@/lib/querySpec";
import type { SuggestedMetric, MetricNeedingMoreData } from "@/lib/aiInsights";
import type { MetricDef } from "@/lib/metrics";

type ReviewRow = SuggestedMetric & {
  approved: boolean;
  possibleDuplicate: MetricDef | null;
  // true cuando el duplicado se descubrió recién al guardar (409 real de
  // upsert-metric-definition), no antes vía findPossibleDuplicates — cambia
  // el texto del aviso (2026-09-01: antes esto solo mostraba un toast de
  // error y cerraba el paso, sin dar la opción correcta de sumar la fuente
  // nueva a la métrica que ya existía — ver comentario en handleConfirm).
  duplicateFromServer?: boolean;
  combining?: boolean;
};

type Props = {
  suggestions: SuggestedMetric[];
  // Métricas que la IA hubiera necesitado inventar un supuesto de negocio
  // (margen, tasa) para proponer sin datos reales — se muestran como
  // referencia, nunca se completan solas del lado frontend.
  needingMoreData: MetricNeedingMoreData[];
  companyId: string | null;
  allMetrics: MetricDef[];
  categories: { id: string; label: string }[];
  defaultCategory: string;
  // La IA solo propone (ver aiInsights.ts) — esto recién persiste algo real
  // al confirmar, vía upsert-metric-definition (el mismo endpoint que ya usa
  // MetricPropertyPanel). Después recarga el catálogo.
  onSaved: () => void;
  // El wizard cierra recién cuando este paso termina (guardado u omitido) —
  // este componente ya no es un modal aparte, es el contenido del paso
  // "Confirmar métricas" (ver GrowthTrackerSheets.tsx, step 5).
  onDone: () => void;
};

// Revisión de lo que devuelve analyze-transactional-sheet (paso "Analizar
// con IA" del wizard de Sheets, GrowthTrackerSheets.tsx). Desde el cambio de
// contrato 2026-08-14, suggested_metrics trae query (QuerySpec estructurado)
// en vez de formula_expression de texto libre, así que ahora sí se puede
// confirmar directo acá contra upsert-metric-definition — antes del cambio
// esto quedaba bloqueado (ver historial de este archivo). La query se
// muestra de solo lectura vía QuerySummary; si el usuario quiere ajustarla
// (no solo nombre/categoría/descripción/unidad), lo hace después desde
// "Editar métrica" con el query builder completo.
export function SuggestedMetricsReview({
  suggestions,
  needingMoreData,
  companyId,
  allMetrics,
  categories,
  defaultCategory,
  onSaved,
  onDone,
}: Props) {
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRows(
      suggestions.map((s) => {
        // mode/target_metric_id ausentes o con un valor no reconocido
        // (backend viejo, o el contrato 2026-09-03 todavía no desplegado del
        // todo — mismo patrón intermitente ya visto con otros endpoints esta
        // sesión) se tratan como "create": es el único modo que no depende
        // de que target_metric_id sea válido, y es el comportamiento que ya
        // existía antes de este cambio.
        const mode = s.mode === "connect" || s.mode === "enrich" ? s.mode : "create";
        const targetMetricId = mode !== "create" && s.target_metric_id ? s.target_metric_id : null;
        // mode !== "create" (contrato 2026-09-03): backend ya resolvió que
        // esto conecta/enriquece una métrica existente (target_metric_id) —
        // no hace falta el heurístico de nombre client-side para estas filas
        // (era el único mecanismo antes de este cambio, y solo atrapaba
        // coincidencias de texto), se aprueban por default como cualquier
        // fila sin ambigüedad.
        if (mode !== "create" && targetMetricId && allMetrics.some((m) => m.id === targetMetricId)) {
          return { ...s, mode, target_metric_id: targetMetricId, approved: true, category: s.category?.trim() || defaultCategory, possibleDuplicate: null };
        }
        // Filtro determinístico previo al 409 real de backend (dedup
        // universal, ver useMetricPropertyForm.ts) — atrapa variantes de
        // formato/substring ("Revenue" ⊂ "Revenue USD") ANTES de
        // desperdiciar un guardado. No atrapa sinónimos entre idiomas
        // ("Sales"/"Ingresos" vs "Revenue") — eso lo hace el 409 real.
        const possibleDuplicate = findPossibleDuplicates(s.name, allMetrics)[0] ?? null;
        return {
          ...s,
          mode: "create",
          target_metric_id: null,
          approved: !possibleDuplicate,
          category: s.category?.trim() || defaultCategory,
          possibleDuplicate,
        };
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestions, defaultCategory]);

  const setRow = (i: number, patch: Partial<ReviewRow>) =>
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  // backend puede errar el destino de un "connect"/"enrich" — antes la única
  // salida era rechazar la fila entera (la fuente no quedaba trackeada en
  // ningún lado). Esto la pasa a "create" sin perder el query propuesto, así
  // el founder decide con qué métrica (si alguna) se relaciona esta fuente,
  // en vez de que backend se lo imponga.
  const switchRowToCreate = (i: number) =>
    setRow(i, { mode: "create", target_metric_id: null, possibleDuplicate: null });

  const approvedCount = rows.filter((r) => r.approved).length;

  const handleConfirm = async () => {
    if (!companyId) return;
    if (rows.filter((r) => r.approved && r.name.trim()).length === 0) {
      onDone();
      return;
    }
    setSaving(true);
    const existingIds = new Set(allMetrics.map((m) => m.id));
    let savedCount = 0;
    let connectedCount = 0; // mode "connect"/"enrich" — no son métricas nuevas, distingue el toast final
    let pendingDuplicateCount = 0;
    let failedSilently = 0;
    const rowErrorMessages: string[] = [];
    const nextRows: ReviewRow[] = [];

    for (const row of rows) {
      if (!row.approved || !row.name.trim()) {
        nextRows.push(row);
        continue;
      }

      // mode "connect"/"enrich" (contrato 2026-09-03): backend ya identificó
      // la métrica existente — se pisa esa (metric_id = target_metric_id) en
      // vez de armar un slug nuevo. Para "enrich" el query ya viene con el
      // cálculo viejo combinado adentro (arithmetic "+"), no hace falta
      // wrapInArithmetic acá (eso solo sigue aplicando a handleCombine, el
      // camino viejo de detección client-side/409).
      if (row.mode !== "create") {
        const target = allMetrics.find((m) => m.id === row.target_metric_id);
        if (!target) {
          rowErrorMessages.push(`"${row.name}" no se pudo conectar. No encontramos la métrica existente.`);
          nextRows.push(row);
          continue;
        }
        const body: Record<string, unknown> = {
          company_id: companyId,
          metric_id: target.id,
          name: target.name,
          category: target.category,
          metric_type: "calculated",
          unit: target.unit ?? null,
          display_order: target.order_index,
          value_type: target.value_type ?? "count",
          query: row.query,
        };
        if (target.description) body.description = target.description;
        if (target.why_it_matters) body.why_it_matters = target.why_it_matters;
        try {
          const res = await fetch(UPSERT_FINANCIAL_METRIC_DEFINITION_URL, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          if (res.status === 401) {
            await handleMembershipError(res);
            setSaving(false);
            setRows(nextRows.concat(rows.slice(nextRows.length)));
            return;
          }
          if (res.ok) {
            connectedCount++;
            continue;
          }
          const data = await res.json().catch(() => null);
          rowErrorMessages.push(backendMessage(data, `No pudimos conectar "${target.name}". Probá de nuevo.`));
          nextRows.push(row);
        } catch {
          failedSilently++;
          nextRows.push(row);
        }
        continue;
      }

      const category = normalizeCategory(row.category, categories);
      if (!category) {
        nextRows.push(row);
        continue;
      }
      const base = slugify(row.name);
      let slug = base;
      let suffix = 2;
      while (existingIds.has(slug)) {
        slug = `${base}_${suffix}`;
        suffix++;
      }
      const displayOrder =
        Math.max(0, ...allMetrics.filter((m) => m.category === category).map((m) => m.order_index)) + 1;
      const body: Record<string, unknown> = {
        company_id: companyId,
        metric_id: slug,
        name: row.name.trim(),
        category,
        metric_type: "calculated",
        unit: row.unit.trim() || null,
        display_order: displayOrder,
        query: row.query,
      };
      if (row.description.trim()) body.description = row.description.trim();
      if (row.why_it_matters.trim()) body.why_it_matters = row.why_it_matters.trim();
      try {
        const res = await fetch(UPSERT_FINANCIAL_METRIC_DEFINITION_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        // Solo el 401 (sesión vencida) es un error sistémico real que
        // justifica frenar el lote entero (handleMembershipError redirige a
        // /login). Cualquier otro status (409 dedup, 400 validación, etc.)
        // es un problema de ESTA fila puntual — se reporta con el mensaje
        // real del backend y se sigue con el resto, nunca se deja el paso
        // trabado sin poder cerrarse.
        if (res.status === 401) {
          await handleMembershipError(res);
          setSaving(false);
          setRows(nextRows.concat(rows.slice(nextRows.length)));
          return;
        }
        if (res.ok) {
          existingIds.add(slug);
          savedCount++;
          continue; // fila resuelta, no vuelve a mostrarse
        }
        // 409 con existing_metric_id resoluble: en vez de solo avisar y
        // seguir (comportamiento viejo — el usuario terminaba sin ninguna
        // acción real más que reintentar con otro nombre), se ofrece
        // "Combinar" para sumar esta fuente a la métrica que ya existe en
        // vez de crear un duplicado. Encontrado en vivo 2026-09-01: subir el
        // mismo tipo de hoja varias veces (ej. un desglose mensual repetido)
        // proponía una métrica nueva cada vez — con 10 archivos similares,
        // 10 métricas "Monto Total" en conflicto, ninguna combinable desde
        // acá.
        if (res.status === 409) {
          const data = await res.json().catch(() => null);
          const existingId = typeof data?.existing_metric_id === "string" ? data.existing_metric_id : null;
          const target = existingId ? allMetrics.find((m) => m.id === existingId) ?? null : null;
          if (target) {
            pendingDuplicateCount++;
            nextRows.push({ ...row, possibleDuplicate: target, duplicateFromServer: true });
            continue;
          }
          rowErrorMessages.push(backendMessage(data, `No pudimos guardar "${row.name}". Probá de nuevo.`));
          nextRows.push(row);
          continue;
        }
        const data = await res.json().catch(() => null);
        rowErrorMessages.push(backendMessage(data, `No pudimos guardar "${row.name}". Probá de nuevo.`));
        nextRows.push(row);
      } catch {
        // Fallo de red real (ej. el gap de CORS intermitente de
        // playwright/README.md — confirmado en vivo 2026-09-02, esta misma
        // request cayó acá) — sin este catch marcando failedSilently más
        // abajo, la fila simplemente desaparecía del flujo sin ningún aviso:
        // ni toast, ni fila visible para reintentar. Bug real introducido
        // al reescribir esta función para el flujo de duplicados — el
        // código original si lo cubría (ver failedSilently más abajo).
        failedSilently++;
        nextRows.push(row);
      }
    }

    setRows(nextRows);
    setSaving(false);
    if (savedCount > 0) {
      toast.success(`${savedCount} métrica${savedCount === 1 ? "" : "s"} agregada${savedCount === 1 ? "" : "s"}`);
    }
    if (connectedCount > 0) {
      toast.success(`${connectedCount} métrica${connectedCount === 1 ? "" : "s"} existente${connectedCount === 1 ? "" : "s"} conectada${connectedCount === 1 ? "" : "s"} a esta fuente`);
    }
    if (savedCount > 0 || connectedCount > 0) onSaved();
    for (const msg of rowErrorMessages) toast.error(msg);
    if (failedSilently > 0) {
      toast.error(`${failedSilently} métrica${failedSilently === 1 ? "" : "s"} no se pudo guardar por un error de red. Probá de nuevo.`);
    }
    if (pendingDuplicateCount > 0) {
      // El paso queda abierto a propósito: hay decisiones reales pendientes
      // (combinar o crear igual), cerrar acá las escondería.
      toast.error(
        `${pendingDuplicateCount} sugerencia${pendingDuplicateCount === 1 ? "" : "s"} ya ${
          pendingDuplicateCount === 1 ? "existe" : "existen"
        }. Revisá abajo antes de continuar.`
      );
      return;
    }
    onDone();
  };

  // Suma la query de esta sugerencia a la de la métrica ya existente
  // (arithmetic "+", ver querySpec.ts) en vez de crear una métrica nueva en
  // conflicto — solo tiene sentido cuando el destino es calculada (tiene una
  // query para extender); una métrica "input" (carga manual) no tiene query,
  // combinar ahí no significa nada — PERO si el destino es "input" (una
  // métrica default como "Revenue" cargada a mano, sin query todavía),
  // conectar sí significa algo: convertirla a calculada usando la query
  // sugerida tal cual, sin mezclar nada (no había query previo que
  // mezclar). Mismo cambio que hace el botón "Cambiar a Calculada y elegir
  // la fuente" de MetricPropertyPanel.tsx, pero disparado desde acá con la
  // fuente ya elegida por la IA en vez de que el usuario la elija a mano
  // después — encontrado en vivo 2026-09-02: sin esto, conectar una hoja
  // nueva nunca tocaba las métricas default existentes ("Revenue" seguía
  // vacía) aunque la IA hubiera reconocido el campo correcto.
  const handleCombine = async (i: number) => {
    const row = rows[i];
    const target = row.possibleDuplicate;
    if (!companyId || !target) return;
    const isConnectingInput = target.metric_type === "input";
    const isMergingCalculated = target.metric_type === "calculated" && !!target.query;
    if (!isConnectingInput && !isMergingCalculated) return;
    setRow(i, { combining: true });
    const query = isConnectingInput ? row.query : wrapInArithmetic("+", target.query!, row.query);
    const body: Record<string, unknown> = {
      company_id: companyId,
      metric_id: target.id,
      name: target.name,
      category: target.category,
      metric_type: "calculated",
      unit: target.unit ?? null,
      display_order: target.order_index,
      value_type: target.value_type ?? "count",
      query,
    };
    if (target.description) body.description = target.description;
    if (target.why_it_matters) body.why_it_matters = target.why_it_matters;
    const verb = isConnectingInput ? "conectar" : "sumar a";
    try {
      const res = await fetch(UPSERT_FINANCIAL_METRIC_DEFINITION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        await handleMembershipError(res);
        setRow(i, { combining: false });
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        toast.error(backendMessage(data, `No pudimos ${verb} "${target.name}". Probá de nuevo.`));
        setRow(i, { combining: false });
        return;
      }
      toast.success(isConnectingInput ? `"${target.name}" conectada a esta fuente` : `Sumado a "${target.name}"`);
      onSaved();
      setRows((prev) => prev.filter((_, idx) => idx !== i));
    } catch {
      toast.error(`No se pudo ${verb} "${target.name}".`);
      setRow(i, { combining: false });
    }
  };

  return (
    <>
      {needingMoreData.length > 0 && (
        <Alert className="mb-4">
          <AlertTriangle size={16} aria-hidden="true" />
          <AlertDescription className="text-xs space-y-1">
            <p className="font-medium">La IA no pudo proponer estas métricas por falta de datos:</p>
            <ul className="list-disc pl-4 space-y-0.5">
              {needingMoreData.map((m, i) => (
                <li key={i}>
                  <span className="font-medium">{m.name}:</span> {m.missing_data_description}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {rows.length === 0 ? (
        <EmptyState bordered={false} icon={Sparkles} title="La IA no encontró métricas nuevas para proponer." />
      ) : (
        <div className="space-y-4">
          {rows.map((row, i) => {
            // mode "connect"/"enrich" (contrato 2026-09-03): backend ya
            // identificó a qué métrica existente corresponde esta fuente —
            // se muestra fijo (nombre/categoría/unidad no se editan acá,
            // vienen de la métrica destino, no de la sugerencia) en vez del
            // formulario completo de "crear métrica nueva". Antes esto
            // siempre proponía crear una métrica en conflicto; ahora backend
            // resuelve la ambigüedad de una, sin depender del heurístico de
            // nombre client-side ni de esperar un 409 al guardar.
            if (row.mode !== "create") {
              const target = allMetrics.find((m) => m.id === row.target_metric_id);
              const targetName = target?.name ?? row.name;
              return (
                <div key={i} className="border border-primary/30 bg-primary/5 rounded-md p-3 space-y-2">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <Checkbox
                      checked={row.approved}
                      onCheckedChange={(c) => setRow(i, { approved: c === true })}
                      className="mt-0.5"
                      aria-label={`Aprobar conexión con ${targetName}`}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium flex items-center gap-1.5">
                        <Combine size={13} strokeWidth={1.5} className="text-primary shrink-0" aria-hidden="true" />
                        {row.mode === "enrich" ? `Suma esta fuente a "${targetName}"` : `Conecta esta fuente a "${targetName}"`}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {row.mode === "enrich"
                          ? "Ya se calculaba sola. Se le suma el aporte de esta hoja sin perder lo que ya tenía."
                          : "Todavía se cargaba a mano. Pasa a calcularse sola con esta fuente."}
                      </p>
                    </div>
                  </label>
                  {row.approved && (
                    <div className="pl-7 space-y-2">
                      <div className="rounded-md bg-surface border border-border p-2.5">
                        <QuerySummary query={row.query} className="text-xs" />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          switchRowToCreate(i);
                        }}
                      >
                        ¿No es esta métrica? Crear como nueva en su lugar
                      </Button>
                    </div>
                  )}
                </div>
              );
            }
            return (
            <div key={i} className="border border-border rounded-md p-3 space-y-3">
              <label className="flex items-start gap-2 cursor-pointer">
                <Checkbox
                  checked={row.approved}
                  onCheckedChange={(c) => setRow(i, { approved: c === true })}
                  className="mt-2.5"
                  aria-label={`Aprobar métrica ${row.name}`}
                />
                <div className="flex-1 min-w-0">
                  <Input
                    value={row.name}
                    onChange={(e) => setRow(i, { name: e.target.value })}
                    aria-label="Nombre de la métrica"
                    className="font-medium"
                  />
                  {row.possibleDuplicate && (
                    <div className="mt-1.5 space-y-1.5">
                      <p className="text-xs text-warning-dark flex items-center gap-1">
                        <AlertTriangle size={11} strokeWidth={1.5} />
                        {row.duplicateFromServer
                          ? `Ya existe "${row.possibleDuplicate.name}". No se creó de nuevo.`
                          : `Parecida a "${row.possibleDuplicate.name}". Revisá antes de crear otra.`}
                      </p>
                      {(row.possibleDuplicate.metric_type === "input" ||
                        (row.possibleDuplicate.metric_type === "calculated" && row.possibleDuplicate.query)) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          disabled={row.combining}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleCombine(i);
                          }}
                        >
                          <Combine size={12} className="mr-1.5" aria-hidden="true" />
                          {row.combining
                            ? "Conectando…"
                            : row.possibleDuplicate.metric_type === "input"
                              ? `Usar esta fuente para "${row.possibleDuplicate.name}"`
                              : `Sumar esta fuente a "${row.possibleDuplicate.name}"`}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </label>

              {row.approved && (
                <div className="pl-7 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <FormField label="Categoría (tab donde aparece)">
                      <Input
                        value={row.category}
                        onChange={(e) => setRow(i, { category: e.target.value })}
                        list={`suggested-metric-category-${i}`}
                        placeholder="Ej: revenue, cash_efficiency"
                      />
                      <datalist id={`suggested-metric-category-${i}`}>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id} />
                        ))}
                      </datalist>
                    </FormField>
                    <FormField label="Unidad">
                      <Input
                        value={row.unit}
                        onChange={(e) => setRow(i, { unit: e.target.value })}
                        placeholder="USD, %, x, meses…"
                      />
                    </FormField>
                  </div>
                  <FormField label="Qué es">
                    <Textarea
                      value={row.description}
                      onChange={(e) => setRow(i, { description: e.target.value })}
                      rows={2}
                    />
                  </FormField>
                  {row.why_it_matters && (
                    <FormField label="Por qué importa">
                      <Textarea
                        value={row.why_it_matters}
                        onChange={(e) => setRow(i, { why_it_matters: e.target.value })}
                        rows={2}
                      />
                    </FormField>
                  )}
                  <div>
                    <p className="text-xs font-medium text-foreground mb-1.5">Consulta</p>
                    <div className="rounded-md bg-surface border border-border p-2.5">
                      <QuerySummary query={row.query} className="text-xs" />
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Se puede ajustar después desde "Editar métrica" con el query builder completo.
                    </p>
                  </div>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}
      <FormActions
        className="mt-4"
        onCancel={onDone}
        cancelLabel="Omitir por ahora"
        onSubmit={handleConfirm}
        submitLabel={approvedCount > 0 ? `Agregar ${approvedCount} métrica${approvedCount === 1 ? "" : "s"}` : "Agregar"}
        busy={saving}
      />
    </>
  );
}
