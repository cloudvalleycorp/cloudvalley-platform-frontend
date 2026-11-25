import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { EmptyState } from "@/components/EmptyState";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { SkeletonSection } from "@/components/SkeletonSection";
import { CohortPicker } from "@/components/connections/CohortPicker";
import { HttpError, errorStatus } from "@/lib/loadError";
import { useFundCohortsQuery } from "@/lib/fundCohorts";
import {
  LINK_ATTENTION_TEXT,
  LINK_DEFAULT_USES,
  LINK_LABEL_MAX,
  LINK_NOTE_MAX,
  LINK_REASON_MAX,
  LINK_REASON_MIN,
  LINK_STATUS_LABEL,
  LINK_TTL_RANGE,
  MAX_ACTIVE_LINKS,
  createFundLink,
  linkCreateMessage,
  listFundLinks,
  parseLinkInt,
  revokeFundLink,
  type CreatedLink,
  type FundLink,
} from "@/lib/fundLinks";

// "Enlaces para startups" de /conexiones. Solo el dueño crea y revoca; el miembro lista. La autorización real es del servidor.
// La URL con el token se muestra una sola vez, al crear. La lista nunca la trae: si se pierde, se revoca el enlace y se crea otro.

const LINKS_KEY = ["fund-links"] as const;
const MEMBER_NOTE = "Solo el dueño del fondo crea y revoca enlaces.";
const EXPLAIN =
  "Comparte un enlace para que una startup cree su cuenta y quede conectada a tu fondo. Por defecto cada startup espera tu aprobación antes de conectarse.";
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-AR") : null);

export function FundLinksSection({ isOwner }: { isOwner: boolean }) {
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: LINKS_KEY,
    queryFn: async () => {
      const r = await listFundLinks();
      if (!r.ok) throw new HttpError(r.status);
      return r.data?.links ?? [];
    },
    retry: false,
  });
  const cohorts = useFundCohortsQuery(true);

  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [ttl, setTtl] = useState(String(LINK_TTL_RANGE.default));
  const [uses, setUses] = useState(String(LINK_DEFAULT_USES));
  const [requireApproval, setRequireApproval] = useState(true);
  const [askNoApproval, setAskNoApproval] = useState(false);
  const [reason, setReason] = useState("");
  const [cohortId, setCohortId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedLink | null>(null); // la URL vive solo mientras el diálogo muestra el resultado
  const creatingRef = useRef(false);

  const [revokeTarget, setRevokeTarget] = useState<FundLink | null>(null);
  const [revokeNote, setRevokeNote] = useState("");
  const [revoking, setRevoking] = useState(false);
  const revokingRef = useRef(false);

  const links = list.data ?? [];
  const activeCount = links.filter((l) => l.status === "active").length;

  const openDialog = () => {
    setLabel("");
    setTtl(String(LINK_TTL_RANGE.default));
    setUses(String(LINK_DEFAULT_USES));
    setRequireApproval(true);
    setReason("");
    setCohortId("");
    setFormError(null);
    setCreated(null);
    setOpen(true);
  };

  const closeDialog = () => {
    if (creating) return;
    setOpen(false);
    setCreated(null); // la URL no se conserva: ya no se puede recuperar
  };

  const submit = async () => {
    if (creatingRef.current) return;
    const ttlDays = parseLinkInt(ttl, LINK_TTL_RANGE.min, LINK_TTL_RANGE.max);
    const maxUses = parseLinkInt(uses, 1, 1_000_000);
    if (ttlDays === null) return setFormError(`La vigencia es de ${LINK_TTL_RANGE.min} a ${LINK_TTL_RANGE.max} días.`);
    if (maxUses === null) return setFormError("Los usos máximos son un número entero de 1 en adelante.");
    const r = reason.trim().length;
    if (r < LINK_REASON_MIN || r > LINK_REASON_MAX) return setFormError(`El motivo es obligatorio: entre ${LINK_REASON_MIN} y ${LINK_REASON_MAX} caracteres.`);
    setFormError(null);
    creatingRef.current = true;
    setCreating(true);
    try {
      const res = await createFundLink({ label, ttlDays, maxUses, requireApproval, reason, cohortId });
      if (!res.ok || !res.data) return setFormError(linkCreateMessage(res));
      setCreated(res.data);
      void qc.invalidateQueries({ queryKey: LINKS_KEY });
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Enlace copiado.");
    } catch {
      toast.error("No pudimos copiar el enlace. Selecciónalo y cópialo a mano.");
    }
  };

  const revoke = async () => {
    if (!revokeTarget || revokingRef.current) return;
    revokingRef.current = true;
    setRevoking(true);
    try {
      const res = await revokeFundLink(revokeTarget.link_id, revokeNote);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success("Enlace revocado. Ya no sirve para entrar.");
      setRevokeTarget(null);
      setRevokeNote("");
      void qc.invalidateQueries({ queryKey: LINKS_KEY });
    } finally {
      revokingRef.current = false;
      setRevoking(false);
    }
  };

  return (
    <section aria-labelledby="fund-links-title" className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h3 id="fund-links-title" className="text-xs font-medium text-foreground uppercase tracking-wide">
            Enlaces para startups
          </h3>
          <p className="text-sm text-muted-foreground mt-1">{EXPLAIN}</p>
        </div>
        {isOwner && (
          <Button size="sm" onClick={openDialog}>
            <Link2 size={14} className="mr-1" aria-hidden="true" /> Crear enlace
          </Button>
        )}
      </div>

      {!isOwner && <p className="text-sm text-muted-foreground">{MEMBER_NOTE}</p>}
      {isOwner && activeCount >= MAX_ACTIVE_LINKS && (
        <p role="status" className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">
          Tienes {MAX_ACTIVE_LINKS} enlaces activos, que es el máximo. Revoca uno para crear otro.
        </p>
      )}

      {list.isLoading ? (
        <div aria-label="Cargando enlaces">
          <SkeletonSection rows={2} columns={3} />
        </div>
      ) : list.isError ? (
        <LoadError what="los enlaces" status={errorStatus(list.error)} onRetry={() => void list.refetch()} forbiddenHint="Solo el equipo del fondo puede verlos." />
      ) : links.length === 0 ? (
        <EmptyState
          icon={Link2}
          title={isOwner ? "Todavía no creaste enlaces para startups." : "Todavía no hay enlaces para startups."}
          description={isOwner ? "Crea uno para que una startup se registre y quede conectada a tu fondo." : undefined}
          className="p-8"
        />
      ) : (
        <ul className="space-y-2" aria-label="Enlaces para startups">
          {links.map((l) => {
            const attention = l.attention ? LINK_ATTENTION_TEXT[l.attention] : null;
            return (
              <li key={l.link_id} className="border border-border rounded-lg p-3 bg-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium truncate">{l.label || "Enlace sin nombre"}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {LINK_STATUS_LABEL[l.status] ?? l.status}
                    {` · ${l.uses} de ${l.max_uses ?? "sin tope"} usos`}
                    {fmt(l.expires_at) && ` · Vence el ${fmt(l.expires_at)}`}
                    {` · ${l.require_approval ? "Requiere tu aprobación" : "Entra conectada sin aprobación"}`}
                    {l.created_by_name && ` · Creado por ${l.created_by_name}`}
                  </div>
                  {attention && <div className="text-xs text-foreground mt-1">{attention}</div>}
                </div>
                {isOwner && l.status !== "revoked" && (
                  <Button size="sm" variant="ghost" className="sm:shrink-0 self-start sm:self-auto" aria-label={`Revocar el enlace ${l.label || "sin nombre"}`} onClick={() => { setRevokeNote(""); setRevokeTarget(l); }}>
                    Revocar
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <FormDialog
        open={open}
        onOpenChange={(o) => !o && closeDialog()}
        title={created ? "Tu enlace está listo" : "Crear enlace para startups"}
        description={
          created
            ? "Cópialo ahora. Por seguridad no lo volvemos a mostrar. Si lo pierdes, revoca este enlace y crea otro."
            : "Cada startup que lo use crea su cuenta y se conecta a tu fondo. Para cambiar la vigencia, los usos o la aprobación después, revoca el enlace y crea otro."
        }
        contentClassName="sm:max-w-lg"
        footer={
          created ? (
            <Button onClick={closeDialog}>Cerrar</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={closeDialog} disabled={creating}>
                Cancelar
              </Button>
              <Button onClick={() => void submit()} disabled={creating}>
                {creating ? "Creando…" : "Crear enlace"}
              </Button>
            </>
          )
        }
      >
        {created ? (
          <div className="space-y-3" aria-live="polite">
            <FormField label="Enlace" htmlFor="created-link-url">
              <div className="flex flex-col sm:flex-row gap-2">
                <Input id="created-link-url" readOnly value={created.url} onFocus={(e) => e.currentTarget.select()} className="h-11" />
                <Button type="button" variant="outline" onClick={() => void copy(created.url)}>
                  <Copy size={14} className="mr-1" aria-hidden="true" /> Copiar enlace
                </Button>
              </div>
            </FormField>
            <p className="text-sm text-muted-foreground">
              {created.max_uses} {created.max_uses === 1 ? "uso" : "usos"}
              {fmt(created.expires_at) && `, vence el ${fmt(created.expires_at)}`}.{" "}
              {created.require_approval ? "Cada startup espera tu aprobación." : "Las startups entran conectadas y usan un cupo de tu plan."}
            </p>
          </div>
        ) : (
          <>
            <FormField label="Nombre del enlace (opcional)" htmlFor="link-label" helpText={`Para reconocerlo en la lista. Hasta ${LINK_LABEL_MAX} caracteres.`}>
              <Input id="link-label" value={label} maxLength={LINK_LABEL_MAX} onChange={(e) => setLabel(e.target.value)} className="h-11" />
            </FormField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Vigencia (días)" htmlFor="link-ttl" helpText={`De ${LINK_TTL_RANGE.min} a ${LINK_TTL_RANGE.max}.`}>
                <Input id="link-ttl" type="number" inputMode="numeric" min={LINK_TTL_RANGE.min} max={LINK_TTL_RANGE.max} step={1} value={ttl} onChange={(e) => setTtl(e.target.value)} className="h-11" />
              </FormField>
              <FormField label="Usos máximos" htmlFor="link-uses" helpText="Cuántas startups pueden usarlo.">
                <Input id="link-uses" type="number" inputMode="numeric" min={1} step={1} value={uses} onChange={(e) => setUses(e.target.value)} className="h-11" />
              </FormField>
            </div>
            <CohortPicker
              id="link-cohort"
              label="Cohorte por defecto (opcional)"
              cohorts={cohorts.data}
              value={cohortId}
              onChange={setCohortId}
              allowCreate
              helpText="Las startups que entren por este enlace quedan en esta cohorte."
            />
            <div className="flex items-start gap-3 rounded-lg border border-border p-3">
              <Switch
                id="link-approval"
                checked={requireApproval}
                onCheckedChange={(on) => {
                  if (on) setRequireApproval(true);
                  else setAskNoApproval(true); // apagarla pide confirmación
                }}
                aria-describedby="link-approval-help"
              />
              <div>
                <label htmlFor="link-approval" className="text-sm font-medium text-foreground">
                  Requerir mi aprobación
                </label>
                <p id="link-approval-help" className="text-xs text-muted-foreground mt-0.5">
                  {requireApproval
                    ? "Cada startup queda pendiente hasta que la apruebes."
                    : "Las startups entran conectadas de inmediato y ocupan un cupo de tu plan."}
                </p>
              </div>
            </div>
            <FormField label="Motivo" htmlFor="link-reason" helpText={`Entre ${LINK_REASON_MIN} y ${LINK_REASON_MAX} caracteres. Queda en el registro del enlace. ${reason.trim().length} de ${LINK_REASON_MAX}.`}>
              <Textarea id="link-reason" rows={2} value={reason} maxLength={LINK_REASON_MAX + 50} onChange={(e) => setReason(e.target.value)} />
            </FormField>
            {formError && (
              <p role="alert" className="text-sm text-destructive-dark">
                {formError}
              </p>
            )}
          </>
        )}
      </FormDialog>

      <ConfirmationDialog
        open={askNoApproval}
        onOpenChange={setAskNoApproval}
        title="Crear el enlace sin aprobación"
        description="Con la aprobación apagada, cada startup que use este enlace entra conectada de inmediato, ve lo que te comparta y ocupa un cupo de tu plan, sin que la revises antes."
        confirmLabel="Apagar la aprobación"
        onConfirm={() => {
          setRequireApproval(false);
          setAskNoApproval(false);
        }}
      />

      <ConfirmationDialog
        open={!!revokeTarget}
        onOpenChange={(o) => !o && !revoking && setRevokeTarget(null)}
        title="Revocar enlace"
        description={
          <>
            El enlace <span className="text-foreground font-medium">{revokeTarget?.label || "sin nombre"}</span> dejará de servir. Las startups que ya entraron siguen conectadas.
            <span className="block mt-3">
              <label htmlFor="revoke-link-note" className="text-foreground text-sm">
                Motivo (opcional)
              </label>
              <Textarea id="revoke-link-note" rows={2} value={revokeNote} maxLength={LINK_NOTE_MAX} onChange={(e) => setRevokeNote(e.target.value)} className="mt-1" />
            </span>
          </>
        }
        confirmLabel="Revocar enlace"
        variant="destructive"
        busy={revoking}
        onConfirm={() => void revoke()}
      />
    </section>
  );
}
