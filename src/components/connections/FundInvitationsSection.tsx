import { personLabel } from "@/lib/personLabel";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Mail } from "lucide-react";
import { Button, Card, CardMessage, CardRow, CardRows, SelectField, TextAreaField } from "@/components/ds";
import { FormDialog } from "@/components/FormDialog";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonSection } from "@/components/SkeletonSection";
import { CohortPicker } from "@/components/connections/CohortPicker";
import { useFundCohortsQuery } from "@/lib/fundCohorts";
import { FUND_INVITE_CAUSE_TEXT, pendingExceedsFree, useFundInviteGate } from "@/lib/fundPlan";
import { useMyPlanQuery } from "@/lib/plans";
import {
  createFundInvitations,
  listFundInvitations,
  resendFundInvitation,
  revokeFundInvitation,
  type CreateItemStatus,
  type FundInvitation,
  type RevokeReasonCode,
  type SlotsWarning,
} from "@/lib/fundInvitations";

// Invitar startups nuevas por correo, desde /conexiones (spec mvp-invitacion-fondo 3.1 a 3.4 y 8.2). Trato de tú (D104).
// Solo el dueño envía, reenvía y revoca; el miembro ve la lista completa en solo lectura. La autorización real es del servidor.

const EXPLAIN_SLOTS = "Invitar a una startup que ya existe reserva un lugar. Invitar a una startup nueva no reserva lugar: se ocupa cuando acepta.";
const SLOTS_WARNING =
  "Tienes más invitaciones enviadas que lugares disponibles. Las primeras en aceptarse ocupan esos lugares. Para ampliar el tope, escribe a team@cloudvalley.vc.";
const MEMBER_NOTE = "Solo el dueño del fondo envía, reenvía y revoca invitaciones.";
const MAX_EMAILS = 10;
const NOTICE = "rounded-card border border-border bg-surface-sidebar px-4 py-3 text-base text-text";

const ITEM_TEXT: Record<CreateItemStatus, string> = {
  sent: "Enviada",
  already_pending: "Ya tenía una invitación pendiente",
  invalid_email: "Correo no válido",
  fund_daily_limit: "Llegaste al límite diario de invitaciones de tu fondo. Prueba mañana",
  failed_to_send: "No pudimos enviarla ahora. Prueba de nuevo más tarde",
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendiente",
  expired: "Vencida",
  redeemed: "Aceptada",
  revoked: "Revocada",
};

const ATTENTION_TEXT: Record<string, string> = {
  cap_reached: "Intentó aceptar y no había lugares disponibles",
  plan_unavailable: "Intentó aceptar y el plan del fondo no lo permitió",
};

const REVOKE_REASONS: { value: RevokeReasonCode; label: string }[] = [
  { value: "no_longer_needed", label: "Ya no hace falta" },
  { value: "wrong_email", label: "Me equivoqué de correo" },
  { value: "other", label: "Otro motivo" },
];

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-AR") : null);

function parseEmails(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(/[\s,;]+/)) {
    const e = part.trim().toLowerCase();
    if (e) seen.add(e);
  }
  return [...seen];
}

export function FundInvitationsSection({
  isOwner,
  planCauseShownAbove = false,
  open: openProp,
  onOpenChange,
  hideWhenEmpty = false,
}: {
  isOwner: boolean;
  planCauseShownAbove?: boolean;
  /** Control externo del diálogo: el botón del vacío de Conexiones lo abre sin duplicar el botón de la sección. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Sin conexiones ni invitaciones, la sección no se muestra: el vacío de la página ya ofrece invitar. */
  hideWhenEmpty?: boolean;
}) {
  const qc = useQueryClient();
  const gate = useFundInviteGate(isOwner);
  const plan = useMyPlanQuery(isOwner);
  const list = useQuery({
    queryKey: ["fund-invitations"],
    queryFn: async () => {
      const r = await listFundInvitations();
      if (!r.ok) throw new Error(r.message);
      return r.data?.invitations ?? [];
    },
    retry: false,
  });

  const [innerOpen, setInnerOpen] = useState(false);
  const open = openProp ?? innerOpen;
  const setOpen = (o: boolean) => {
    setInnerOpen(o);
    onOpenChange?.(o);
  };
  const [raw, setRaw] = useState("");
  const [cohortId, setCohortId] = useState(""); // cohorte por defecto de las startups invitadas ("" = sin cohorte)
  const cohorts = useFundCohortsQuery(isOwner && open);
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<{ email: string; status: CreateItemStatus }[] | null>(null);
  const [slotsWarning, setSlotsWarning] = useState<SlotsWarning | null>(null);
  const sendingRef = useRef(false); // el estado llega tarde: el doble clic se frena con una marca síncrona

  const actingRef = useRef(false); // guarda síncrona de Reenviar y Revocar (busyId se lee de un cierre viejo)
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<FundInvitation | null>(null);
  const [revokeReason, setRevokeReason] = useState<RevokeReasonCode>("no_longer_needed");

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["fund-invitations"] });
    void qc.invalidateQueries({ queryKey: ["my-plan"] });
  };

  const resetForm = () => {
    setRaw("");
    setCohortId("");
    setFormError(null);
    setResults(null);
  };
  const openDialog = () => {
    resetForm();
    setOpen(true);
  };
  // Abierto desde fuera (vacío de Conexiones): se parte de un formulario limpio.
  useEffect(() => {
    if (openProp) resetForm();
  }, [openProp]);

  const submit = async () => {
    if (sendingRef.current) return;
    const emails = parseEmails(raw);
    if (emails.length === 0) return setFormError("Escribe al menos un correo.");
    if (emails.length > MAX_EMAILS) return setFormError(`Puedes invitar hasta ${MAX_EMAILS} correos por vez.`);
    setFormError(null);
    sendingRef.current = true;
    setSending(true);
    try {
      const res = await createFundInvitations(emails, cohortId || null);
      if (!res.ok) {
        setFormError(res.message);
        return;
      }
      setResults((res.data?.results ?? []).map((r) => ({ email: r.email, status: r.status })));
      setSlotsWarning(res.data?.warnings?.slots ?? null);
      refresh();
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const resend = async (inv: FundInvitation) => {
    if (actingRef.current) return;
    actingRef.current = true;
    setBusyId(inv.invitation_id);
    try {
      const res = await resendFundInvitation(inv.invitation_id);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Invitación reenviada. El enlace anterior ya no sirve.");
      refresh();
    } finally {
      actingRef.current = false;
      setBusyId(null);
    }
  };

  const revoke = async () => {
    if (!revokeTarget || actingRef.current) return;
    actingRef.current = true;
    setBusyId(revokeTarget.invitation_id);
    try {
      const res = await revokeFundInvitation(revokeTarget.invitation_id, revokeReason);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Invitación revocada");
      setRevokeTarget(null);
      refresh();
    } finally {
      actingRef.current = false;
      setBusyId(null);
    }
  };

  const showSlotsWarning = isOwner && (slotsWarning ? slotsWarning.pending > slotsWarning.free : pendingExceedsFree(plan.data?.fund_plan));
  // "Sin plan": si la página ya muestra el mismo texto (planCauseShownAbove) no se repite; si no, se muestra aquí.
  const blocked = isOwner && !!gate.cause;
  const cause = blocked && !(gate.cause === "plan_missing" && planCauseShownAbove) ? FUND_INVITE_CAUSE_TEXT[gate.cause] : null;
  const invitations = list.data ?? [];

  // Sin invitaciones que mostrar: se oculta lo que el rol no puede usar (miembro), lo apagado o bloqueado por el servidor y el vacío total.
  const hideList = !list.isLoading && !list.isError && invitations.length === 0 && (!isOwner || blocked || hideWhenEmpty);

  return (
    <>
    {!hideList && (
    <section aria-labelledby="fund-invitations-title" className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h3 id="fund-invitations-title" className="text-md font-medium text-text-secondary">
            Invitar startups nuevas
          </h3>
          <p className="text-base text-text-secondary mt-1">{EXPLAIN_SLOTS}</p>
        </div>
        {isOwner && !blocked && !gate.loading && (
          <Button size="sm" className="self-start sm:shrink-0" icon={<Mail aria-hidden="true" />} onClick={openDialog}>
            Invitar startups nuevas
          </Button>
        )}
      </div>

      {!isOwner && <p className="text-base text-text-secondary">{MEMBER_NOTE}</p>}
      {cause && (
        <p role="status" className={NOTICE}>
          {cause}
        </p>
      )}
      {showSlotsWarning && (
        <p role="status" className={NOTICE}>
          {SLOTS_WARNING}
        </p>
      )}

      {list.isLoading ? (
        <div aria-label="Cargando invitaciones">
          <SkeletonSection rows={3} columns={3} />
        </div>
      ) : list.isError ? (
        <Card>
          <CardMessage tone="error" onRetry={() => void list.refetch()}>
            No pudimos cargar las invitaciones. {list.error instanceof Error ? list.error.message : ""}
          </CardMessage>
        </Card>
      ) : invitations.length === 0 ? (
        <EmptyState
          icon={Mail}
          title={isOwner ? "Todavía no has enviado invitaciones a startups nuevas." : "Todavía no hay invitaciones a startups nuevas."}
          description={
            isOwner
              ? "Aquí verás si cada invitación está pendiente, aceptada o vencida. Usa el botón de arriba para enviar la primera."
              : "Aquí verás el estado de las invitaciones que envíe el dueño del fondo."
          }
          className="p-8"
        />
      ) : (
        <Card>
        <CardRows aria-label="Invitaciones a startups nuevas">
          {invitations.map((inv) => {
            const attention = inv.attention ? ATTENTION_TEXT[inv.attention] : null;
            const attempt = fmt(inv.last_redeem_attempt_at);
            const actionable = isOwner && (inv.status === "pending" || inv.status === "expired");
            return (
              <CardRow key={inv.invitation_id}>
                <div className="flex w-full min-w-0 flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium truncate">{personLabel(inv.email)}</div>
                  <div className="text-xs text-text-secondary mt-1">
                    {STATUS_LABEL[inv.status] ?? inv.status}
                    {fmt(inv.created_at) && ` · Enviada el ${fmt(inv.created_at)}`}
                    {inv.status === "pending" && fmt(inv.expires_at) && ` · Vence el ${fmt(inv.expires_at)}`}
                    {inv.company_name && ` · ${inv.company_name}`}
                  </div>
                  {attention && (
                    <div className="mt-1 flex items-start gap-1 text-xs text-text">
                      <AlertTriangle size={12} strokeWidth={1.5} className="shrink-0 mt-1" aria-hidden="true" />
                      <span>
                        {attention}
                        {attempt && ` · Último intento: ${attempt}`}
                      </span>
                    </div>
                  )}
                </div>
                {actionable && (
                  <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                    <Button size="sm" disabled={!!busyId} aria-label={`Reenviar invitación a ${personLabel(inv.email)}`} onClick={() => void resend(inv)}>
                      Reenviar
                    </Button>
                    {inv.status === "pending" && (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={!!busyId}
                        aria-label={`Revocar invitación a ${personLabel(inv.email)}`}
                        onClick={() => {
                          setRevokeReason("no_longer_needed");
                          setRevokeTarget(inv);
                        }}
                      >
                        Revocar
                      </Button>
                    )}
                  </div>
                )}
                </div>
              </CardRow>
            );
          })}
        </CardRows>
        </Card>
      )}
    </section>
    )}

      <FormDialog
        size="regular"
        busy={sending}
        open={open}
        onOpenChange={(o) => !sending && setOpen(o)}
        title="Invitar startups nuevas"
        description="Cada correo recibe un enlace para crear su startup y conectarla a tu fondo. Se ocupa un lugar cuando acepta."
        footer={
          results ? (
            <Button variant="secondary" onClick={() => setOpen(false)}>Cerrar</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setOpen(false)} disabled={sending}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={() => void submit()} disabled={sending}>
                {sending ? "Enviando…" : "Enviar invitación"}
              </Button>
            </>
          )
        }
      >
        {results ? (
          <div className="space-y-2" aria-live="polite">
            <ul className="text-base space-y-1">
              {results.map((r) => (
                <li key={r.email}>
                  <span className="font-medium">{r.email}</span>: {ITEM_TEXT[r.status] ?? r.status}
                </li>
              ))}
            </ul>
            {slotsWarning && slotsWarning.pending > slotsWarning.free && <p className="text-base">{SLOTS_WARNING}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <TextAreaField
              label="Correos"
              id="invite-emails"
              hint={`Hasta ${MAX_EMAILS}, separados por coma, espacio o salto de línea.`}
              error={formError ? <span role="alert">{formError}</span> : undefined}
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              rows={4}
              placeholder="fundador@startup.com"
            />
            <CohortPicker
              id="invite-cohort"
              label="Batch (opcional)"
              cohorts={cohorts.data}
              value={cohortId}
              onChange={setCohortId}
              allowCreate
              helpText="Las startups que acepten quedan en este batch."
            />
          </div>
        )}
      </FormDialog>

      <ConfirmationDialog
        open={!!revokeTarget}
        onOpenChange={(o) => !o && setRevokeTarget(null)}
        title="Revocar invitación"
        description={
          <>
            El enlace enviado a <span className="text-text font-medium">{personLabel(revokeTarget?.email)}</span> dejará de servir.
            <SelectField
              className="mt-3 text-left"
              label="Motivo"
              id="revoke-reason"
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value as RevokeReasonCode)}
            >
              {REVOKE_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </SelectField>
          </>
        }
        confirmLabel="Revocar"
        variant="destructive"
        busy={!!busyId}
        onConfirm={() => void revoke()}
      />
    </>
  );
}
