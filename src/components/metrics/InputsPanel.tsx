import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { useUrlState } from "@/hooks/useUrlState";
import { Info, Pencil, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PrivacyToggle } from "@/components/privacy/PrivacyToggle";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { sourceLabel, type MetricDef, type InputsMap } from "@/lib/metrics";
import { CURRENCY_REQUIRED_MESSAGE, type SubmitTextOutcome } from "@/lib/financialData";
import { CurrencyCombobox } from "@/components/settings/CurrencyCombobox";
import { formatAmount, formatNumber, formatNumberExample, toPlainNumber } from "@/lib/formatAmount";
import type { NumberFormat } from "@/lib/companySettings";
import { RecordHistoryDialog } from "@/components/metrics/RecordHistoryDialog";
import { formatWhen } from "@/lib/recordHistory";
import { NOT_YOURS_MESSAGE } from "@/lib/memberPermissions";

// Origen y última corrección de un valor (los campos de corrección son opcionales: el investor no los recibe).
type RecordMetaLike = { origin: string | null; submitted_by_user_id: string | null; submitted_at: string | null; edited_by_user_id?: string | null; edited_at?: string | null };

type Props = {
  inputs: MetricDef[];
  values: InputsMap;
  // Formato de numeración de la startup (null = todavía sin configurar). Sale de useCompanySettings.
  numberFormat: NumberFormat | null;
  settingsLoading?: boolean;
  // Período del que se muestran y cargan los valores ("YYYY-MM"). Al cambiar, la edición abierta se descarta.
  period: string;
  // Carga un valor nuevo: el texto viaja tal cual se escribió, el servidor es el único parser. Un número solo
  // se manda al resolver una ambigüedad. `period` es el período con el que se abrió la edición.
  onSubmit: (inputKey: string, text: string | number, currency: string | null, period: string) => Promise<SubmitTextOutcome>;
  // Vuelve a pedir los valores al servidor; false si falló.
  onReload?: () => Promise<boolean>;
  onInfo: (m: MetricDef) => void;
  privacy?: Record<string, boolean>;
  onTogglePrivacy?: (metricId: string, next: boolean) => Promise<void>;
  // Ids de los valores ya cargados en el período (input_key -> id). Con ellos un valor se corrige o se elimina con auditoría.
  recordIds?: Record<string, string>;
  // Moneda del valor cargado (input_key -> código ISO, null = sin moneda).
  currencies?: Record<string, string | null>;
  // Valores del período en varias monedas a la vez (input_key -> { USD: 10, ARS: 2000, none: 5 }).
  valuesByCurrency?: Record<string, Record<string, number>>;
  // Id de cada valor cuando hay varias monedas (input_key -> { USD: id, none: id }); sin él esa moneda no se corrige.
  recordIdsByCurrency?: Record<string, Record<string, string>>;
  // Nombres de las métricas calculadas que usan este dato (para avisar qué se recalcula).
  calculatedUsing?: (inputKey: string) => string[];
  periodLabel?: string;
  // true = corregido; false o un texto = falló (el texto es el mensaje real del servidor).
  onCorrect?: (inputKey: string, value: number, recordId?: string, currency?: string | null, reason?: string) => Promise<boolean | string>;
  // `recordId` y `currency` identifican el valor cuando la fila tiene más de una moneda.
  onRemove?: (inputKey: string, recordId?: string, currency?: string | null) => Promise<boolean>;
  // Empresa de los valores: con ella cada valor cargado ofrece "Ver historial".
  companyId?: string | null;
  // Origen de cada valor (input_key -> quién y cuándo lo cargó). Sin origen no se escribe nada.
  recordMeta?: Record<string, RecordMetaLike>;
  // Con varias monedas en la fila: input_key -> moneda ("none" = sin moneda) -> quién y cuándo cargó cada una.
  // Opcional: sin él las sublíneas de moneda quedan sin autor. El investor nunca recibe autor ni fecha.
  recordMetaByCurrency?: Record<string, Record<string, RecordMetaLike>>;
  // Huso de la empresa para las fechas (null = el del navegador).
  timezone?: string | null;
  // Nombre del miembro a partir de su id (null = no se pudo resolver; nunca se muestra el id).
  memberName?: (userId: string | null) => string | null;
  // Solo el dueño o un admin deshace; el resto lo ve deshabilitado con el motivo.
  canUndo?: boolean;
  // Quien mira. Con `askReasonForOthers` (un miembro con permiso) corregir un valor que cargó otra persona pide el motivo.
  currentUserId?: string | null;
  // Moneda base de la startup (Configuración): se precarga al cargar un valor de dinero.
  baseCurrency?: string | null;
  // Id de quien mira: un miembro solo deshace sus propias correcciones.
  undoOnlyBy?: string | null;
  askReasonForOthers?: boolean;
};

// El rótulo se fija al abrir: un cambio de mes después no lo reescribe.
type HistoryTarget = { key: string; recordId: string; currency: string | null; label: string };

// La clave de "sin moneda" en los mapas por moneda del servidor.
const NONE = "none";

type Edit = { key: string; mode: "new" | "correct"; recordId?: string; currency: string | null; period: string; byCurrency?: boolean };

const NO_OWNER = NOT_YOURS_MESSAGE;

export function InputsPanel({
  inputs,
  values,
  numberFormat,
  settingsLoading = false,
  period,
  onSubmit,
  onReload,
  onInfo,
  privacy,
  onTogglePrivacy,
  recordIds,
  currencies,
  valuesByCurrency,
  recordIdsByCurrency,
  calculatedUsing,
  periodLabel,
  onCorrect,
  onRemove,
  companyId,
  recordMeta,
  recordMetaByCurrency,
  timezone = null,
  memberName,
  canUndo = false,
  currentUserId = null,
  baseCurrency = null,
  undoOnlyBy,
  askReasonForOthers = false,
}: Props) {
  const [edit, setEdit] = useState<Edit | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<string[] | null>(null);
  const [exists, setExists] = useState<{ recordId: string | null } | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  // Se guardó en el servidor pero no se pudo actualizar la pantalla.
  const [staleKey, setStaleKey] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  // Id de la última operación: una respuesta de una corrida vieja se descarta.
  const runRef = useRef(0);
  const [removing, setRemoving] = useState<{ key: string; name: string; recordId?: string; currency?: string | null; curLabel?: string } | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  // El historial de un valor es una tarea con URL (?historial=<recordId>): se abre por enlace, Atrás lo cierra y recargar lo conserva.
  const [historialParam, setHistorialParam] = useUrlState<string>("historial", "");
  const resolveName = memberName ?? (() => null);

  // Una sola línea de texto con el origen del valor; si falta el origen no se escribe nada.
  const originLineFor = (meta: RecordMetaLike | undefined): string | null => {
    if (!meta || meta.origin !== "manual") return null;
    const who = meta.submitted_by_user_id ? ` por ${resolveName(meta.submitted_by_user_id) ?? "Un miembro del equipo"}` : "";
    const when = meta.submitted_at ? formatWhen(meta.submitted_at, timezone) : "";
    return `Cargado a mano${who}${when ? ` el ${when}` : ""}`;
  };
  const originLine = (key: string): string | null => originLineFor(recordMeta?.[key]);
  // "Corregido por {nombre} el {fecha}": solo si el servidor informó la corrección.
  const editedLineFor = (meta: RecordMetaLike | undefined): string | null => {
    if (!meta?.edited_at && !meta?.edited_by_user_id) return null;
    const who = meta.edited_by_user_id ? ` por ${resolveName(meta.edited_by_user_id) ?? "Un miembro del equipo"}` : "";
    const when = meta.edited_at ? formatWhen(meta.edited_at, timezone) : "";
    return `Corregido${who}${when ? ` el ${when}` : ""}`;
  };
  // Un miembro que corrige un valor cargado por otra persona tiene que decir por qué.
  const [reason, setReason] = useState("");
  const authorOf = (key: string, currency: string | null | undefined, byCurrency: boolean | undefined): string | null => {
    const meta = byCurrency ? recordMetaByCurrency?.[key]?.[currency ?? NONE] : recordMeta?.[key];
    return meta?.submitted_by_user_id ?? null;
  };

  const example = formatNumberExample(numberFormat);
  const ofPeriod = periodLabel ? ` de ${periodLabel}` : "";
  const history: HistoryTarget | null = (() => {
    if (!historialParam) return null;
    for (const m of inputs) {
      const key = m.input_key;
      if (!key) continue;
      if (recordIds?.[key] === historialParam) return { key, recordId: historialParam, currency: currencies?.[key] ?? null, label: `${m.name}${ofPeriod}` };
      for (const [cur, id] of Object.entries(recordIdsByCurrency?.[key] ?? {})) {
        if (id === historialParam) {
          const code = cur === NONE ? null : cur;
          return { key, recordId: historialParam, currency: code, label: `${m.name}${ofPeriod} en ${code ?? "sin moneda"}` };
        }
      }
    }
    return null;
  })();
  const setHistory = (t: HistoryTarget | null) => setHistorialParam(t ? t.recordId : "", t ? undefined : { replace: true });
  // Regla 9: un valor que no existe (enlace viejo o valor eliminado) se avisa y se limpia de la URL.
  // Moneda de cada valor (puede no ser la base): primero la base y las que la empresa ya usó en el período, después el buscador.
  const usedCurrencies = [
    baseCurrency,
    ...Object.values(currencies ?? {}),
    ...Object.values(valuesByCurrency ?? {}).flatMap((byCur) => Object.keys(byCur).filter((c) => c !== NONE)),
  ];
  const hasRecords = Object.keys(recordIds ?? {}).length > 0 || Object.keys(recordIdsByCurrency ?? {}).length > 0;
  useEffect(() => {
    if (historialParam && !history && hasRecords) {
      toast.info("No encontramos ese valor. Puede que se haya eliminado.");
      setHistorialParam("", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historialParam, history, hasRecords]);

  const reset = () => {
    runRef.current += 1;
    setEdit(null);
    setDraft("");
    setReason(""); // el motivo de una corrección anterior no se reutiliza: hay que escribirlo de nuevo
    setError(null);
    setCandidates(null);
    setExists(null);
    setBusy(false);
  };

  // Otro período es otro conjunto de valores: nada de lo escrito para el anterior sobrevive.
  useEffect(() => {
    reset();
    setSavedKey(null);
    setStaleKey(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period]);

  // Cancelar y Escape no actúan mientras se guarda: la fila no puede quedar en un estado distinto al del servidor.
  const cancel = () => {
    if (!busy) reset();
  };

  const clearFeedback = () => {
    setError(null);
    setCandidates(null);
    setExists(null);
  };

  const startNew = (m: MetricDef) => {
    reset();
    setSavedKey(null);
    setStaleKey(null);
    // Se propone la moneda de la métrica o, si no declara una, la moneda base de la startup (D65).
    setEdit({ key: m.input_key!, mode: "new", currency: m.value_type === "money" ? m.currency ?? baseCurrency ?? null : null, period });
  };

  // Borrador de un número existente: con el formato de la empresa ("2.700,25"); sin formato, sin separadores de miles.
  const draftText = (n: number): string =>
    numberFormat ? formatNumber(n, numberFormat) : String(n).replace(".", ",");

  const startCorrect = (key: string, current: number, recordId?: string, currency?: string | null) => {
    reset();
    setSavedKey(null);
    setStaleKey(null);
    setDraft(draftText(current));
    setEdit({ key, mode: "correct", recordId: recordId ?? recordIds?.[key], currency: currency !== undefined ? currency : (currencies?.[key] ?? null), period, byCurrency: currency !== undefined });
  };

  const finishSaved = (key: string, out: Extract<SubmitTextOutcome, { status: "saved" }>) => {
    reset();
    if (out.refreshFailed) setStaleKey(key);
    else setSavedKey(key);
  };

  const submitNew = async (m: MetricDef, text: string | number, currency: string | null, editPeriod: string) => {
    const key = m.input_key!;
    const run = ++runRef.current;
    setBusy(true);
    clearFeedback();
    const out = await onSubmit(key, text, currency, editPeriod);
    if (run !== runRef.current) return; // llegó tarde: la pantalla ya está en otra cosa
    setBusy(false);
    if (out.status === "saved") {
      finishSaved(key, out);
    } else if (out.status === "ambiguous") {
      setCandidates(out.candidates);
    } else if (out.status === "exists") {
      setExists({ recordId: out.recordId });
    } else {
      setError(out.message);
    }
  };

  const retryReload = async (key: string) => {
    if (!onReload || reloading) return;
    setReloading(true);
    const ok = await onReload();
    setReloading(false);
    if (ok) {
      setStaleKey(null);
      setSavedKey(key);
    }
  };

  const commit = async (m: MetricDef) => {
    if (!edit || busy) return;
    const text = draft.trim();
    const key = m.input_key!;
    if (text === "") {
      // Un valor cargado no se borra por dejar el campo vacío: para eliminarlo está el botón con confirmación.
      reset();
      return;
    }
    if (edit.mode === "correct") {
      if (!onCorrect) return;
      const num = toPlainNumber(text, numberFormat);
      if (num === null) {
        setError(`No pudimos leer ese número. Escríbelo así: ${example}${numberFormat === null ? " (sin puntos de miles hasta que elijas cómo escribes los números)" : ""}.`);
        return;
      }
      // Un miembro que corrige lo que cargó otra persona tiene que decir por qué (el servidor lo exige igual).
      const author = authorOf(key, edit.currency, edit.byCurrency);
      const needsReason = askReasonForOthers && !!author && author !== currentUserId;
      if (needsReason && reason.trim() === "") {
        setError("Cuéntanos el motivo de la corrección para poder guardarla.");
        return;
      }
      const why = needsReason ? reason.trim() : undefined;
      const run = ++runRef.current;
      setBusy(true);
      setError(null);
      const result = edit.byCurrency
        ? why
          ? await onCorrect(key, num, edit.recordId, edit.currency, why)
          : await onCorrect(key, num, edit.recordId, edit.currency)
        : why
          ? await onCorrect(key, num, edit.recordId, undefined, why)
          : await onCorrect(key, num, edit.recordId);
      if (run !== runRef.current) return;
      setBusy(false);
      if (result === true) {
        reset();
        setSavedKey(key);
      } else {
        setError(typeof result === "string" && result ? result : "No pudimos corregir el valor. Prueba de nuevo.");
      }
      return;
    }
    // D65: un valor de dinero no se guarda sin moneda. Porcentajes, ratios y conteos no la llevan.
    if (m.value_type === "money" && edit.currency === null) {
      setError(CURRENCY_REQUIRED_MESSAGE);
      return;
    }
    await submitNew(m, text, edit.currency, edit.period);
  };

  return (
    <section className="border border-border rounded-lg bg-card overflow-hidden">
      <header className="px-5 py-4 border-b border-border">
        <h2 className="text-sm font-medium">Datos del mes</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Carga tus números del mes. Las métricas calculadas se actualizan solas.
        </p>
        {numberFormat === null && !settingsLoading && (
          <p className="text-xs text-muted-foreground mt-2">
            Todavía no dijiste cómo escribes los números ({example} o {formatNumberExample("en")}). Si algún monto es dudoso, te lo vamos a preguntar.{" "}
            <Link to="/settings" className="text-primary-dark underline underline-offset-2">
              Configura cómo escribes los números
            </Link>
          </p>
        )}
      </header>
      <div className="divide-y divide-border">
        {inputs.map((m) => {
          const key = m.input_key!;
          const current = values[key];
          const multi = valuesByCurrency?.[key];
          const isEditing = edit?.key === key;
          const syncedFrom = sourceLabel(m.source);
          const existingId = recordIds?.[key];
          const isMoney = m.value_type === "money";
          const fmt = (v: number, currency: string | null) => formatAmount(v, { numberFormat, valueType: m.value_type, currency });
          const unitSuffix = m.value_type === "count" && m.unit ? ` ${m.unit}` : "";
          return (
            <div
              key={m.id}
              id={`fila-${m.id}`}
              tabIndex={-1}
              className="flex flex-col gap-3 px-5 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:bg-surface/50 transition-colors sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 sm:flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  {onTogglePrivacy && (
                    <PrivacyToggle isPublic={privacy?.[m.id] ?? true} onChange={(next) => onTogglePrivacy(m.id, next)} />
                  )}
                  <span className="text-sm font-medium">{m.name}</span>
                </div>
                {m.description && <p className="text-xs text-muted-foreground mt-0.5">{m.description}</p>}
                {syncedFrom ? (
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    Viene de la planilla {syncedFrom}.
                    <button
                      type="button"
                      onClick={() => onInfo(m)}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`Ver el detalle de ${m.name}`}
                    >
                      <Info size={14} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1 sm:items-end sm:min-w-[16rem]">
                {syncedFrom ? (
                  <div className="min-h-11 flex items-center text-sm font-medium">
                    {current !== undefined ? `${fmt(current, currencies?.[key] ?? null)}${unitSuffix}` : "Sin dato"}
                  </div>
                ) : isEditing ? (
                  <div
                    className="flex w-full flex-col gap-2 sm:items-end"
                    onKeyDown={(e) => {
                      if (e.key === "Escape") cancel();
                    }}
                  >
                    <div className="flex w-full flex-wrap items-center gap-2 sm:justify-end">
                      {isMoney && edit.mode === "new" && (
                        <CurrencyCombobox
                          label={`Moneda de ${m.name}`}
                          value={edit.currency}
                          disabled={busy}
                          pinned={usedCurrencies}
                          placeholder="Elegir la moneda"
                          onChange={(code) => setEdit({ ...edit, currency: code })}
                          className="sm:w-56"
                        />
                      )}
                      {isMoney && edit.mode === "correct" && (
                        <span className="text-sm text-muted-foreground">{edit.currency ?? "Sin moneda"}</span>
                      )}
                      <Input
                        autoFocus
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={draft}
                        disabled={busy}
                        onChange={(e) => {
                          setDraft(e.target.value);
                          clearFeedback();
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            commit(m);
                          }
                        }}
                        placeholder={example}
                        className="h-11 min-w-0 flex-1 text-right text-sm sm:w-40 sm:flex-none"
                        aria-label={m.name}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={`ejemplo-${key}`}
                      />
                    </div>
                    <p id={`ejemplo-${key}`} className="text-xs text-muted-foreground sm:text-right">
                      Ejemplo: {example}
                      {m.value_type === "percentage" ? ". Sin el símbolo %" : ""}
                    </p>
                    {candidates && (
                      <div role="alert" className="w-full rounded-lg border border-border bg-surface p-3 sm:text-right">
                        <p className="text-sm">{`¿Quisiste escribir ${candidates.join(" o ")}?`}</p>
                        <div className="mt-2 flex flex-wrap gap-2 sm:justify-end">
                          {candidates.map((c) => {
                            // Se manda el número: reenviar la cadena "1.234" volvería a ser ambiguo.
                            const n = Number(c);
                            const readable = Number.isFinite(n);
                            const label = readable ? `${formatNumber(n, "es", 6)} (${Number.isInteger(n) ? "sin decimales" : "con decimales"})` : c;
                            return (
                              <Button
                                key={c}
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => {
                                  setDraft(c);
                                  submitNew(m, readable ? n : c, edit.currency, edit.period);
                                }}
                              >
                                {label}
                              </Button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {exists && (
                      <div role="alert" className="w-full rounded-lg border border-border bg-surface p-3 sm:text-right">
                        <p className="text-sm">Ya hay un valor cargado para este mes.</p>
                        {onCorrect ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-2"
                            onClick={() => {
                              // update-record conserva la moneda del registro y recibe un número: el borrador pasa a
                              // número sin separadores (o se vacía si no se puede leer sin dudas).
                              const plain = toPlainNumber(draft, numberFormat);
                              setDraft(plain === null ? "" : draftText(plain));
                              setExists(null);
                              setError(null);
                              setEdit({ ...edit, mode: "correct", recordId: exists.recordId ?? existingId, currency: currencies?.[key] ?? null });
                            }}
                          >
                            Corregirlo
                          </Button>
                        ) : (
                          <p className="mt-1 text-xs text-muted-foreground">{NO_OWNER}</p>
                        )}
                      </div>
                    )}
                    {edit.mode === "correct" && askReasonForOthers && (() => {
                      const author = authorOf(key, edit.currency, edit.byCurrency);
                      return author && author !== currentUserId ? (
                        <div className="w-full sm:text-right">
                          <label htmlFor={`motivo-${key}`} className="text-xs font-medium">
                            Motivo de la corrección (obligatorio)
                          </label>
                          <Input
                            id={`motivo-${key}`}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            maxLength={300}
                            aria-required="true"
                            className="mt-1 min-h-11 sm:ml-auto sm:max-w-sm"
                          />
                          <p className="mt-1 text-xs text-muted-foreground">Este valor lo cargó otra persona. Queda registrado en el historial.</p>
                        </div>
                      ) : null;
                    })()}
                    {error && (
                      <p role="alert" className="text-xs text-destructive-dark sm:text-right">
                        {error}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={cancel}>
                        Cancelar
                      </Button>
                      <Button type="button" size="sm" disabled={busy} onClick={() => commit(m)}>
                        {busy ? "Guardando…" : error ? "Reintentar" : "Guardar"}
                      </Button>
                    </div>
                  </div>
                ) : multi ? (
                  <ul className="flex flex-col gap-1 sm:items-end" aria-label={`Valores de ${m.name}${ofPeriod} por moneda`}>
                    {Object.entries(multi).map(([cur, v]) => {
                      const code = cur === NONE ? null : cur;
                      const id = recordIdsByCurrency?.[key]?.[cur];
                      const curLabel = code ?? "sin moneda";
                      const curOrigin = originLineFor(recordMetaByCurrency?.[key]?.[cur]);
                      return (
                        <li key={cur} className="flex flex-wrap items-center gap-1 sm:justify-end">
                          <span className="text-sm font-medium">{fmt(v, code)}</span>
                          {onCorrect && id ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="min-h-11"
                              onClick={() => startCorrect(key, v, id, code)}
                              aria-label={`Corregir ${m.name}${ofPeriod} en ${curLabel}`}
                            >
                              <Pencil size={14} aria-hidden="true" />
                              Corregir
                            </Button>
                          ) : null}
                          {companyId && id ? (
                            <button
                              type="button"
                              onClick={() => setHistory({ key, recordId: id, currency: code, label: `${m.name}${ofPeriod} en ${curLabel}` })}
                              className="inline-flex min-h-11 items-center text-xs text-primary-dark underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              aria-label={`Ver historial de ${m.name}${ofPeriod} en ${curLabel}`}
                            >
                              Ver historial
                            </button>
                          ) : null}
                          {onRemove && id ? (
                            <button
                              type="button"
                              onClick={() => setRemoving({ key, name: m.name, recordId: id, currency: code, curLabel })}
                              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-destructive-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              aria-label={`Eliminar el valor de ${m.name}${ofPeriod} en ${curLabel}`}
                            >
                              <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                            </button>
                          ) : null}
                          {curOrigin && <p className="w-full text-xs text-muted-foreground sm:text-right">{curOrigin}</p>}
                          {editedLineFor(recordMetaByCurrency?.[key]?.[cur]) && (
                            <p className="w-full text-xs text-muted-foreground sm:text-right">{editedLineFor(recordMetaByCurrency?.[key]?.[cur])}</p>
                          )}
                        </li>
                      );
                    })}
                    <li className="text-xs text-muted-foreground sm:text-right list-none">
                      Hay un valor por moneda; no se suman ni se elige uno.
                      {!onCorrect ? ` ${NO_OWNER}` : ""}
                    </li>
                  </ul>
                ) : current !== undefined ? (
                  <div className="flex items-center gap-1">
                    <span className="text-sm font-medium">{`${fmt(current, currencies?.[key] ?? null)}${unitSuffix}`}</span>
                    {onCorrect && existingId ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => startCorrect(key, current)}
                        aria-label={`Corregir ${m.name}${ofPeriod}`}
                      >
                        <Pencil size={14} aria-hidden="true" />
                        Corregir
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">Sin dato</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => startNew(m)} aria-label={`Cargar ${m.name}${ofPeriod}`}>
                      <Pencil size={14} aria-hidden="true" />
                      Cargar valor
                    </Button>
                  </div>
                )}
                {!syncedFrom && !isEditing && current !== undefined && !multi && originLine(key) && (
                  <p className="text-xs text-muted-foreground sm:text-right">{originLine(key)}</p>
                )}
                {!syncedFrom && !isEditing && current !== undefined && !multi && editedLineFor(recordMeta?.[key]) && (
                  <p className="text-xs text-muted-foreground sm:text-right">{editedLineFor(recordMeta?.[key])}</p>
                )}
                {!syncedFrom && !isEditing && current !== undefined && !multi && companyId && existingId && (
                  <button
                    type="button"
                    onClick={() => setHistory({ key, recordId: existingId, currency: currencies?.[key] ?? null, label: `${m.name}${ofPeriod}` })}
                    className="inline-flex min-h-11 items-center self-start text-xs text-primary-dark underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:self-end"
                    aria-label={`Ver historial de ${m.name}${ofPeriod}`}
                  >
                    Ver historial
                  </button>
                )}
                {!syncedFrom && !isEditing && current !== undefined && !onCorrect && !multi && (
                  <p className="text-xs text-muted-foreground sm:text-right">{NO_OWNER}</p>
                )}
                {staleKey === key && !isEditing && (
                  <div role="alert" className="text-xs text-warning-dark sm:text-right">
                    <p>Guardado en el servidor, no pudimos actualizar la pantalla. Recarga.</p>
                    {onReload && (
                      <Button type="button" variant="outline" size="sm" className="mt-1" disabled={reloading} onClick={() => retryReload(key)}>
                        {reloading ? "Recargando…" : "Reintentar"}
                      </Button>
                    )}
                  </div>
                )}
                {savedKey === key && !isEditing && (current !== undefined || !!multi) && (
                  <p role="status" className="text-xs text-success-dark sm:text-right">
                    Guardado
                  </p>
                )}
              </div>

              {onRemove && existingId && !isEditing ? (
                <button
                  type="button"
                  onClick={() => setRemoving({ key, name: m.name })}
                  className={cn(
                    "inline-flex h-11 w-11 shrink-0 items-center justify-center self-end rounded-lg text-muted-foreground hover:bg-surface hover:text-destructive-dark sm:self-start",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  )}
                  aria-label={`Eliminar el valor de ${m.name}${ofPeriod}`}
                >
                  <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      <ConfirmationDialog
        open={removing !== null}
        onOpenChange={(o) => !o && !removeBusy && setRemoving(null)}
        title={removing ? `Eliminar el valor de ${removing.name}${ofPeriod}${removing.curLabel ? ` en ${removing.curLabel}` : ""}` : ""}
        description="Se elimina solo este valor. Queda registrado en el historial y las métricas que lo usan van a mostrar sin dato en este período."
        confirmLabel="Eliminar valor"
        variant="destructive"
        busy={removeBusy}
        onConfirm={async () => {
          if (!removing || !onRemove) return;
          setRemoveBusy(true);
          const ok = removing.recordId ? await onRemove(removing.key, removing.recordId, removing.currency) : await onRemove(removing.key);
          setRemoveBusy(false);
          if (ok) setRemoving(null);
        }}
      />
      {history && companyId && (() => {
        const def = inputs.find((i) => i.input_key === history.key);
        return (
          <RecordHistoryDialog
            open
            onOpenChange={(o) => !o && setHistory(null)}
            companyId={companyId}
            recordId={history.recordId}
            label={history.label}
            numberFormat={numberFormat}
            valueType={def?.value_type}
            currency={history.currency}
            timezone={timezone}
            canUndo={canUndo}
            undoOnlyBy={undoOnlyBy}
            memberName={resolveName}
            affectedMetrics={calculatedUsing?.(history.key)}
            onUndone={onReload ?? (async () => true)}
          />
        );
      })()}
    </section>
  );
}
