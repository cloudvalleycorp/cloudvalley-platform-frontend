import { personLabel } from "@/lib/personLabel";
import { Link } from "react-router-dom";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mail, Pencil } from "lucide-react";
import { Button, Switch } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ReasonDialog } from "@/components/ReasonDialog";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonSection } from "@/components/SkeletonSection";
import { listFundInvitations, revokeFundInvitationAsAdmin, type FundInvitation } from "@/lib/fundInvitations";
import { PLATFORM_SETTINGS_NAME, REASON_MAX, isValidReason, postManagePlans, type AdminFundPlanData } from "@/lib/plans";
import { REASON_HELP, REASON_RANGE_MESSAGE, buildInviteSwitchPayload, validateInviteSwitchForm } from "@/lib/planForms";

// Vista del admin de la invitación de startups por el fondo (spec mvp-invitacion-fondo 3.2, 3.4, 3.8 y 8.3).
// La ruta es solo admin y la autorización real es del servidor. Trato de tú (D104).

const DEFAULT_DAILY_MAX_HINT = "Es la cantidad máxima de invitaciones que el fondo puede enviar por día.";
const COVERED_REQUIRED_FOR_SWITCH =
  `Para activar las invitaciones de un fondo Premium primero hay que cargar el tope de consultas de IA de las startups cubiertas (en ${PLATFORM_SETTINGS_NAME}, tope mensual de IA por plan).`;

const STATUS_LABEL: Record<string, string> = { pending: "Pendiente", expired: "Vencida", redeemed: "Aceptada", revoked: "Revocada" };
/** Razones de bloqueo del canje que el spec nombra (4.2, punto 3). Un código desconocido se muestra tal cual como respaldo. */
const BLOCKED_REASON_TEXT: Record<string, string> = {
  ineligible_email: "El correo ya tiene una cuenta en CloudValley, así que no puede crear una startup con esta invitación.",
};
export const blockedReasonText = (code: string) => BLOCKED_REASON_TEXT[code] ?? code;
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-AR") : null);

export function inviteStateText(plan: AdminFundPlanData | null): string {
  if (!plan) return "Sin plan cargado";
  const on = plan.invitations_enabled === true ? "Activadas" : "Apagadas";
  const max = plan.invite_daily_max;
  return max === null || max === undefined ? `${on} · tope diario sin definir` : `${on} · tope diario ${max}`;
}

export function FundInvitationsAdmin({ fundId, fundName, plan }: { fundId: string; fundName: string; plan: AdminFundPlanData | null }) {
  const [configuring, setConfiguring] = useState(false);
  return (
    <div className="space-y-4">
      <section aria-labelledby={`fund-invites-${fundId}`} className="space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <h3 id={`fund-invites-${fundId}`} className="text-base font-medium text-text">Invitar startups nuevas</h3>
            <p className="text-base text-text-secondary mt-1">{inviteStateText(plan)}</p>
          </div>
          {plan && (
            <Button size="sm" variant="secondary" onClick={() => setConfiguring(true)}>
              <Pencil size={14} aria-hidden="true" /> Configurar invitaciones
            </Button>
          )}
        </div>
      </section>
      <InvitationsList fundId={fundId} />
      {configuring && plan && <InviteSwitchDialog fundId={fundId} fundName={fundName} plan={plan} onClose={() => setConfiguring(false)} />}
    </div>
  );
}

function InviteSwitchDialog({ fundId, fundName, plan, onClose }: { fundId: string; fundName: string; plan: AdminFundPlanData; onClose: () => void }) {
  const queryClient = useQueryClient();
  const original = { enabled: plan.invitations_enabled === true, dailyMax: plan.invite_daily_max ?? null };
  const [enabled, setEnabled] = useState(original.enabled);
  const [dailyMax, setDailyMax] = useState(original.dailyMax === null ? "" : String(original.dailyMax));
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  // La salida a Ajustes de la plataforma depende de la causa estructurada del servidor, no del texto del error.
  const [showPlansLink, setShowPlansLink] = useState(false);
  const inflight = useRef(false); // guarda síncrona: el estado `busy` llega tarde y no frena un doble clic
  const form = { enabled, dailyMax, reason };
  const errors = validateInviteSwitchForm(form);

  const summary =
    enabled === original.enabled
      ? "El interruptor queda como está."
      : enabled
        ? `Vas a activar las invitaciones de ${fundName}: su dueño podrá enviar enlaces para crear startups nuevas.`
        : `Vas a apagar las invitaciones de ${fundName}: su dueño no podrá enviar ni reenviar enlaces.`;

  const submit = async () => {
    if (inflight.current) return;
    setSubmitted(true);
    setServerError(null);
    setShowPlansLink(false);
    if (Object.keys(errors).length > 0) return;
    const payload = buildInviteSwitchPayload(fundId, form, original);
    if (Object.keys(payload).every((k) => ["action", "fund_id", "reason"].includes(k))) {
      setServerError("No has cambiado nada. Modifica el interruptor o el tope diario, o cancela.");
      return;
    }
    inflight.current = true;
    setBusy(true);
    try {
      const result = await postManagePlans(payload);
      if (!result.ok) {
        setShowPlansLink(result.code === "covered_required");
        setServerError(result.code === "covered_required" ? COVERED_REQUIRED_FOR_SWITCH : result.message);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["admin-fund-plan", fundId] });
      await queryClient.invalidateQueries({ queryKey: ["admin-fund-plans-all"] });
      toast.success("Invitaciones del fondo guardadas.");
      onClose();
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  return (
    <FormDialog
      size="narrow"
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Invitaciones del fondo"
      description={`Fondo: ${fundName}. El cambio queda registrado con tu motivo.`}
      onSubmit={() => void submit()}
      submitLabel={busy ? "Guardando…" : "Guardar"}
      busy={busy}
    >
      <Switch id="invites-enabled" className="rounded-btn border border-border px-3 py-3" label="Invitaciones activadas" checked={enabled} onCheckedChange={setEnabled} />
      <p role="status" className="text-base text-text-secondary">{summary}</p>
      <FormField label="Tope diario de invitaciones" htmlFor="invite-daily-max" helpText={DEFAULT_DAILY_MAX_HINT} error={submitted ? errors.dailyMax : undefined}>
        <Input id="invite-daily-max" type="number" inputMode="numeric" min={1} step={1} value={dailyMax} onChange={(e) => setDailyMax(e.target.value)} />
      </FormField>
      <FormField label="Motivo" htmlFor="invite-switch-reason" helpText={`${REASON_HELP} ${reason.trim().length} de ${REASON_MAX}.`} error={submitted ? errors.reason : undefined}>
        <Textarea id="invite-switch-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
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

function InvitationsList({ fundId }: { fundId: string }) {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["admin-fund-invitations", fundId],
    queryFn: async () => {
      const r = await listFundInvitations({ fundId, limit: 100 });
      if (!r.ok) throw new Error(r.message);
      return r.data;
    },
    retry: false,
  });
  const [target, setTarget] = useState<FundInvitation | null>(null);
  const invitations = list.data?.invitations ?? [];

  return (
    <section aria-label="Invitaciones del fondo" className="space-y-2">
      {list.isLoading ? (
        <div aria-label="Cargando invitaciones">
          <SkeletonSection rows={3} columns={3} />
        </div>
      ) : list.isError ? (
        <div className="rounded-btn border border-border p-4 text-base flex items-center justify-between gap-3" aria-live="polite">
          <span className="text-danger">No pudimos cargar las invitaciones. {list.error instanceof Error ? list.error.message : ""}</span>
          <Button size="sm" variant="secondary" onClick={() => void list.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : invitations.length === 0 ? (
        <EmptyState icon={Mail} title="Este fondo todavía no envió invitaciones." description="Aquí verás los enlaces que envíe para sumar startups, con su estado y la opción de revocarlos. Aparecerán cuando el fondo envíe el primero." className="p-6" />
      ) : (
        <>
          <ul className="space-y-2" aria-label="Invitaciones a startups nuevas">
            {invitations.map((inv) => (
              <li key={inv.invitation_id} className="border border-border rounded-btn p-3 bg-surface-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium truncate">{personLabel(inv.email)}</div>
                  <div className="text-xs text-text-secondary mt-1">
                    {STATUS_LABEL[inv.status] ?? inv.status}
                    {fmt(inv.created_at) && ` · Enviada el ${fmt(inv.created_at)}`}
                    {inv.status === "pending" && fmt(inv.expires_at) && ` · Vence el ${fmt(inv.expires_at)}`}
                    {inv.company_name && ` · ${inv.company_name}`}
                  </div>
                  {inv.admin_blocked_reason && <div className="text-xs text-text mt-1">Motivo del bloqueo: {blockedReasonText(inv.admin_blocked_reason)}</div>}
                  {inv.status === "redeemed" && (
                    <div className="text-xs text-text-secondary mt-1">Ya fue aceptada y no se revoca. Para quitar la conexión, desconecta la startup.</div>
                  )}
                </div>
                {(inv.status === "pending" || inv.status === "expired") && (
                  <Button size="sm" variant="danger" className="shrink-0" aria-label={`Revocar invitación a ${personLabel(inv.email)}`} onClick={() => setTarget(inv)}>
                    Revocar
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {list.data?.next_cursor && <p className="text-xs text-text-secondary">Se muestran las primeras 100 invitaciones.</p>}
        </>
      )}
      {target && (
        <RevokeDialog
          invitation={target}
          onClose={() => setTarget(null)}
          onDone={() => {
            setTarget(null);
            void qc.invalidateQueries({ queryKey: ["admin-fund-invitations", fundId] });
            void qc.invalidateQueries({ queryKey: ["admin-fund-plan", fundId] });
          }}
        />
      )}
    </section>
  );
}

function RevokeDialog({ invitation, onClose, onDone }: { invitation: FundInvitation; onClose: () => void; onDone: () => void }) {
  return (
    <ReasonDialog
      size="narrow"
      idPrefix="admin-revoke"
      title="Revocar invitación"
      description={`El enlace enviado a ${personLabel(invitation.email)} dejará de servir. Queda registrado con tu motivo y no se puede deshacer.`}
      submitLabel="Revocar"
      busyLabel="Revocando…"
      submitVariant="destructive"
      onClose={onClose}
      onSubmit={async (reason) => {
        const res = await revokeFundInvitationAsAdmin(invitation.invitation_id, reason);
        if (!res.ok) return res.message;
        toast.success("Invitación revocada.");
        onDone();
        return null;
      }}
    />
  );
}
