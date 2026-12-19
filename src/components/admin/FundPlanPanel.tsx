import { Link } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button, Checkbox } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { PLATFORM_SETTINGS_NAME, REASON_MAX, fetchFundPlans, formatPlanDate, planExpiryAlert, postManagePlans, todayIso, type AdminFundPlan, type AdminFundPlanData } from "@/lib/plans";
import { FundInvitationsAdmin } from "@/components/admin/FundInvitationsAdmin";
import { creditsText } from "@/components/admin/AiCreditsPlansCard";
import { REASON_HELP, buildFundPlanPayload, parseSeatQuota, validateFundPlanForm, type FundPlanFormState } from "@/lib/planForms";

/** "3 de 10" cuando hay tope, "Sin definir" cuando el fondo no tiene tope cargado. Un tope de 0 es 0, no "sin definir". */
export function capText(plan: AdminFundPlanData | null): string {
  if (!plan || plan.connection_cap === null || plan.connection_cap === undefined) return "Sin definir";
  return `${plan.connected_count} de ${plan.connection_cap}`;
}

/** "2 de 5 usadas"; "Ninguno cargado" cuando no hay cupo ni seats asignados (el servidor trata un cupo ausente como 0). */
export function seatsText(plan: AdminFundPlanData | null): string {
  if (!plan) return "Sin dato";
  const quota = plan.seat_quota ?? 0;
  if (quota === 0 && !plan.seats_assigned_count) return "Ninguno cargado";
  return `${plan.seats_assigned_count ?? 0} de ${quota} usadas`;
}

/** Aviso al editar: bajar el cupo por debajo de lo asignado no quita ningún seat (blando hacia adelante), pero el admin debe saberlo. */
export function affectedSeatsWarning(plan: AdminFundPlanData | null, form: FundPlanFormState): string | null {
  const used = plan?.seats_assigned_count ?? 0;
  const quota = parseSeatQuota(form.seatQuota ?? "");
  if (quota !== null && !Number.isNaN(quota) && used > quota) {
    const n = used === 1 ? "1 startup con cobertura Premium" : `${used} startups con cobertura Premium`;
    return `El fondo tiene ${n} y la nueva cobertura Premium disponible es ${quota}. No se quita ninguna cobertura Premium: solo se frenan las asignaciones nuevas.`;
  }
  return null;
}

export function reservedText(plan: AdminFundPlanData | null): string {
  if (!plan) return "Sin dato";
  const n = plan.reserved_invites_count ?? 0;
  return `${n} reservada${n === 1 ? "" : "s"} por invitaciones`;
}

/** Plan del fondo, tope, ocupación e invitaciones reservadas (solo admin). Edición con motivo obligatorio. */
export function FundPlanPanel({ fundId, fundName, onLoaded }: { fundId: string; fundName: string; onLoaded?: () => void }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-fund-plan", fundId],
    queryFn: async () => (await fetchFundPlans({ fundId, limit: 1 })).items[0] ?? null,
    retry: retryUnlessClientError,
  });
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!query.isLoading) onLoaded?.();
  }, [query.isLoading, onLoaded]);

  if (query.isLoading) return <LoadingCard lines={3} />;
  if (query.isError || !query.data) {
    return <LoadError what="el plan del fondo" status={query.isError ? errorStatus(query.error) : 404} onRetry={() => void query.refetch()} forbiddenHint="Solo un admin puede verlo." />;
  }
  const data: AdminFundPlan = query.data;
  const plan = data.fund_plan;

  return (
    <section aria-labelledby={`fund-plan-${fundId}`} className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <h2 id={`fund-plan-${fundId}`} className="text-base font-medium text-text">Plan y cobertura Premium</h2>
        <Button size="sm" variant="secondary" icon={<Pencil aria-hidden="true" />} onClick={() => setEditing(true)}>
          {plan ? "Editar tope y vigencia" : "Cargar tope y vigencia"}
        </Button>
      </div>

      <p className="text-xs text-text-secondary">
        Lugares: cuántas startups puede conectar el fondo. Cobertura Premium: startups conectadas a las que el fondo les asignó Premium, hasta el máximo que cargas aquí.
      </p>

      {(data.missing_plan || !plan) && (
        <p role="status" className="rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base">
          Este fondo no tiene tope ni vigencia cargados. No puede conectar startups hasta que lo cargues.
        </p>
      )}

      {plan && (
        <div className="overflow-x-auto">
          <table className="w-full text-base">
            <caption className="sr-only">Plan y cobertura Premium de {fundName}</caption>
            <tbody>
              <tr className="border-t border-border">
                <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-text-secondary">Vigencia</th>
                <td className="py-2 text-text">
                  {formatPlanDate(plan.plan_valid_until) ? `Hasta el ${formatPlanDate(plan.plan_valid_until)}` : "Sin vencimiento"}
                  {planExpiryAlert(plan.plan_valid_until) === "soon" && <span className="text-text-secondary">{" "}(vence en menos de 30 días)</span>}
                  {planExpiryAlert(plan.plan_valid_until) === "expired" && <span className="text-text-secondary">{" "}(vencido)</span>}
                </td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-text-secondary">Cobertura Premium</th>
                <td className="py-2 text-text">{seatsText(plan)}</td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-text-secondary">Startups conectadas</th>
                <td className="py-2 text-text">
                  {capText(plan)}
                  {plan.connection_cap === 0 && <span className="text-text-secondary">{" "}(no puede conectar startups)</span>}
                </td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-text-secondary">Invitaciones</th>
                <td className="py-2 text-text">{reservedText(plan)}</td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-text-secondary">Tope mensual de IA</th>
                <td className="py-2 text-text">{creditsText(plan.ai_credits_monthly)}</td>
              </tr>
              <tr className="border-t border-border">
                <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-text-secondary">Lugares libres para conectar</th>
                <td className="py-2 text-text">{plan.connection_cap === null ? "Sin dato" : plan.available}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <FundInvitationsAdmin fundId={fundId} fundName={fundName} plan={plan} />

      {editing && (
        <FundPlanDialog
          fundId={fundId}
          fundName={fundName}
          plan={plan}
          onClose={() => setEditing(false)}
          onSaved={async () => {
            setEditing(false);
            await queryClient.invalidateQueries({ queryKey: ["admin-fund-plan", fundId] });
            await queryClient.invalidateQueries({ queryKey: ["admin-fund-plans-all"] });
            toast.success("Plan del fondo guardado.");
          }}
        />
      )}
    </section>
  );
}

export function FundPlanDialog({
  fundId,
  fundName,
  plan,
  onClose,
  onSaved,
}: {
  fundId: string;
  fundName: string;
  plan: AdminFundPlanData | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const creating = !plan;
  const original = useMemo(
    () => (plan ? { cap: plan.connection_cap, until: plan.plan_valid_until, credits: plan.ai_credits_monthly ?? null, seatQuota: plan.seat_quota ?? 0 } : null),
    [plan],
  );
  const [form, setForm] = useState<FundPlanFormState>({
    cap: plan && plan.connection_cap !== null && plan.connection_cap !== undefined ? String(plan.connection_cap) : "",
    credits: plan?.ai_credits_monthly !== null && plan?.ai_credits_monthly !== undefined ? String(plan.ai_credits_monthly) : "",
    seatQuota: plan ? String(plan.seat_quota ?? 0) : "",
    validUntil: plan?.plan_valid_until ?? "",
    reason: "",
  });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  // La salida a Ajustes de la plataforma depende de la causa estructurada del servidor, no del texto del error.
  const [showPlansLink, setShowPlansLink] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [mustConfirm, setMustConfirm] = useState(false);
  const errors = validateFundPlanForm(form, { creating, originalUntil: plan?.plan_valid_until ?? null });
  const set = (patch: Partial<FundPlanFormState>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    setSubmitted(true);
    setServerError(null);
    setShowPlansLink(false);
    if (Object.keys(errors).length > 0) return;
    if (affectedSeatsWarning(plan, form) && !confirmed) {
      setMustConfirm(true);
      return;
    }
    const payload = buildFundPlanPayload(fundId, form, original);
    if (!creating && Object.keys(payload).every((k) => ["action", "fund_id", "reason"].includes(k))) {
      setServerError("No has cambiado nada del plan. Modifica algún dato o cancela.");
      return;
    }
    setBusy(true);
    const result = await postManagePlans(payload);
    setBusy(false);
    if (!result.ok) {
      setShowPlansLink(result.code === "covered_required");
      setServerError(result.code === "covered_required" ? `Para pasar el fondo a Premium primero hay que cargar el tope de consultas de IA de las startups cubiertas (en ${PLATFORM_SETTINGS_NAME}, tope mensual de IA por plan).` : result.message);
      return;
    }
    await onSaved();
  };

  return (
    <FormDialog
      size="regular"
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={creating ? "Cargar tope y vigencia del fondo" : "Editar tope y vigencia del fondo"}
      description={`Fondo: ${fundName}. Bajar el tope o la cobertura Premium disponible no desconecta a nadie ni quita cobertura Premium: solo frena lo nuevo. El cambio queda registrado con tu motivo.`}
      onSubmit={submit}
      submitLabel={busy ? "Guardando…" : "Guardar"}
      busy={busy}
    >
      <FormField
        label="Tope de startups conectadas"
        htmlFor="fund-cap"
        helpText={creating ? "Obligatorio al crear. Escribe 0 si todavía no puede conectar." : "Vacío deja el tope como está. 0 significa que no puede conectar."}
        error={submitted ? errors.cap : undefined}
      >
        <Input id="fund-cap" type="number" inputMode="numeric" min={0} max={10000} step={1} value={form.cap} onChange={(e) => set({ cap: e.target.value })} />
      </FormField>
      <FormField
        label="Tope mensual de IA del fondo (consultas)"
        htmlFor="fund-credits"
        helpText="Son las consultas de IA por mes del Asistente del fondo. Vacío deja el valor como está (sin definir si todavía no se cargó); 0 deja al fondo sin IA."
        error={submitted ? errors.credits : undefined}
      >
        <Input id="fund-credits" type="number" inputMode="numeric" min={0} step={1} value={form.credits ?? ""} onChange={(e) => set({ credits: e.target.value })} aria-describedby={undefined} />
      </FormField>
      <FormField
        label="Cobertura Premium disponible"
        htmlFor="fund-seat-quota"
        helpText={creating ? "Cuántas startups conectadas puede cubrir con Premium el fondo. Vacío o 0: todavía no tiene cobertura Premium." : "Vacío deja la cobertura Premium disponible como está. 0 deja al fondo sin cobertura Premium nueva."}
        error={submitted ? errors.seatQuota : undefined}
      >
        <Input
          id="fund-seat-quota"
          type="number"
          inputMode="numeric"
          min={0}
          max={1000}
          step={1}
          value={form.seatQuota ?? ""}
          onChange={(e) => {
            set({ seatQuota: e.target.value });
            setConfirmed(false);
            setMustConfirm(false);
          }}
        />
      </FormField>
      <FormField label="Vigente hasta (inclusive)" htmlFor="fund-valid-until" helpText="Vacío significa sin vencimiento." error={submitted ? errors.validUntil : undefined}>
        <Input id="fund-valid-until" type="date" min={todayIso()} value={form.validUntil} onChange={(e) => set({ validUntil: e.target.value })} />
      </FormField>
      <FormField label="Motivo" htmlFor="fund-plan-reason" helpText={`${REASON_HELP} ${form.reason.trim().length} de ${REASON_MAX}.`} error={submitted ? errors.reason : undefined}>
        <Textarea id="fund-plan-reason" rows={3} value={form.reason} onChange={(e) => set({ reason: e.target.value })} aria-invalid={submitted && errors.reason ? true : undefined} />
      </FormField>
      {affectedSeatsWarning(plan, form) && (
        <div role="status">
          <Checkbox
            label={`${affectedSeatsWarning(plan, form)} Confirmo el cambio.`}
            error={mustConfirm && !confirmed ? "Marca la confirmación para guardar." : undefined}
            checked={confirmed}
            onCheckedChange={(v) => setConfirmed(v === true)}
          />
        </div>
      )}
      {serverError && (
        <p role="alert" className="text-base text-danger">
          {serverError}
          {showPlansLink && (
            <>
              {" "}
              {/* El diálogo está abierto en la misma ruta que el ancla: se cierra antes de navegar. */}
              <Link to="/admin/plans?bloque=ajustes" onClick={onClose} className="underline underline-offset-2 hover:no-underline">
                Ir a {PLATFORM_SETTINGS_NAME}
              </Link>
            </>
          )}
        </p>
      )}
    </FormDialog>
  );
}
