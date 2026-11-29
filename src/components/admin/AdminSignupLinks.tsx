import { DELETED_PERSON } from "@/lib/personLabel";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/EmptyState";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { ReasonDialog } from "@/components/ReasonDialog";
import { SectionCard } from "@/components/SectionCard";
import {
  KIND_LABEL,
  LINK_CLASS_LABEL,
  LINK_STATUS_ADMIN,
  LINK_TTL,
  MAX_FUND_CAP_IN_LINK,
  buildCreateLinkPayload,
  emptyLinkForm,
  fetchAdminLinks,
  grantSummary,
  postSignup,
  type AdminLink,
  type LinkForm,
  type SignupKind,
} from "@/lib/adminSignup";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { isPayloadError } from "@/lib/platformSettings";
import { formatPlanDate } from "@/lib/plans";

// Enlaces de registro del admin (genéricos y con plan acordado, para startups y fondos) y los de los fondos (ver y revocar con motivo).
// Contrato: create_signup_link, resend_signup_link y revoke_signup_link en `manage-plans`. La URL se devuelve UNA sola vez al crear
// (con "Enviar por correo" no se devuelve: la lleva el correo). La lista nunca trae token ni correo en claro.

export const LINKS_KEY = ["admin-signup-links"] as const;
const SELECT = "block w-full h-11 rounded-md border border-border bg-background px-3 text-sm";
const NOTE_STARTUP = "Este enlace es para una persona que aún no se registró. Si ya se registró, asígnale el plan desde la ficha de la startup.";
const NOTE_FUND = "Este enlace es para una persona que aún no se registró. Si ya se registró, asígnale el plan desde la ficha del fondo.";
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-AR") : "Sin dato");

export function AdminSignupLinksCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: LINKS_KEY, queryFn: fetchAdminLinks, staleTime: 15_000, retry: retryUnlessClientError });
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ url: string | null; sent: boolean | null; link: AdminLink } | null>(null);
  const [revoking, setRevoking] = useState<AdminLink | null>(null);
  const [resending, setResending] = useState<AdminLink | null>(null);
  useUnauthorizedRedirect(errorStatus(q.error));
  // Los enlaces públicos permanentes tienen su propio bloque.
  const links = (q.data?.links ?? []).filter((l) => !l.public);
  const refresh = () => qc.invalidateQueries({ queryKey: LINKS_KEY });

  return (
    <SectionCard
      padding="sm"
      title="Enlaces de registro"
      description="Enlaces del admin con o sin plan acordado, y los que crearon los fondos. Cada enlace sirve para una persona que aún no se registró."
      action={
        <Button size="sm" onClick={() => setCreating(true)}>
          <Link2 size={14} className="mr-1" aria-hidden="true" /> Crear enlace
        </Button>
      }
    >
      {q.isLoading ? (
        <LoadingCard lines={3} />
      ) : q.isError || !q.data ? (
        <LoadError what="los enlaces" status={errorStatus(q.error)} onRetry={() => void q.refetch()} forbiddenHint="Solo un admin puede verlos." bordered={false} className="p-4" />
      ) : links.length === 0 ? (
        <EmptyState icon={Link2} title="Todavía no hay enlaces de registro." description="Crea uno para invitar a una startup o a un fondo, con el plan ya cargado si corresponde." bordered={false} className="p-8" />
      ) : (
        <>
          {q.data.hasMore && <p role="status" className="mb-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm">Se muestran los primeros 100 enlaces.</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Enlaces de registro</caption>
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-4 font-normal">Enlace</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Estado</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Usos</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Canjeado por</th>
                  <th scope="col" className="py-2 font-normal"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {links.map((l) => {
                  const grant = grantSummary(l.plan_grant, l.kind);
                  const canResend = l.class !== "fund" && l.bound_to_email && l.status === "active" && l.uses === 0;
                  return (
                    <tr key={l.link_id} className="border-t border-border align-top">
                      <th scope="row" className="py-2.5 pr-4 text-left font-medium text-foreground">
                        {l.label || "Sin nombre"}
                        <span className="block text-xs font-normal text-muted-foreground">
                          {KIND_LABEL[l.kind] ?? l.kind} · {LINK_CLASS_LABEL[l.class] ?? l.class}
                          {l.class === "fund" ? "" : ` · vence el ${fmt(l.expires_at)}`}
                        </span>
                        {grant && <span className="block text-xs font-normal text-muted-foreground">Plan: {grant}</span>}
                        {l.bound_to_email && (
                          <span className="block text-xs font-normal text-muted-foreground">
                            Atado a {l.email_hint ?? "un correo"} · {l.send_count} {l.send_count === 1 ? "envío" : "envíos"}
                          </span>
                        )}
                      </th>
                      <td className="py-2.5 pr-4 text-foreground">{LINK_STATUS_ADMIN[l.status] ?? l.status}</td>
                      <td className="py-2.5 pr-4 text-foreground">{l.uses} de {l.max_uses ?? "sin tope"}</td>
                      <td className="py-2.5 pr-4 text-foreground">
                        {(l.redeemed_by ?? []).length === 0 ? (
                          "Sin dato"
                        ) : (
                          <ul>
                            {(l.redeemed_by ?? []).map((r, i) => (
                              <li key={i} className="break-all">
                                {r.email === "" ? DELETED_PERSON : r.email ?? "Sin correo"}
                                <span className="text-xs text-muted-foreground">{r.discarded ? " · plan acordado descartado, creó su startup con Basic" : r.consumed ? " · creó su organización" : " · pendiente de crearla"}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {canResend && (
                            <Button size="sm" variant="outline" onClick={() => setResending(l)} aria-label={`Reenviar el enlace ${l.label || "sin nombre"}`}>
                              Reenviar
                            </Button>
                          )}
                          {l.status !== "revoked" && (
                            <Button size="sm" variant="ghost" onClick={() => setRevoking(l)} aria-label={`Revocar el enlace ${l.label || "sin nombre"}`}>
                              Revocar
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {creating && (
        <CreateLinkDialog
          onClose={() => setCreating(false)}
          onCreated={async (r) => {
            setCreating(false);
            setCreated(r);
            await refresh();
          }}
        />
      )}

      {created && <LinkCreatedDialog url={created.url} sent={created.sent} onClose={() => setCreated(null)} />}

      {revoking && (
        <ReasonDialog
          idPrefix="revoke-link"
          title="Revocar enlace"
          description={`El enlace ${revoking.label || "sin nombre"} dejará de servir. Si ya se canjeó, no se quita el plan: se corrige desde la ficha. Queda registrado con tu motivo.`}
          submitLabel="Revocar enlace"
          submitVariant="destructive"
          onClose={() => setRevoking(null)}
          onSubmit={async (reason) => {
            const r = await postSignup({ action: "revoke_signup_link", link_id: revoking.link_id, reason });
            if (!r.ok) return r.message;
            toast.success("Enlace revocado.");
            await refresh();
            setRevoking(null);
            return null;
          }}
        />
      )}

      {resending && (
        <ResendDialog
          link={resending}
          onClose={() => setResending(null)}
          onDone={async (sent) => {
            setResending(null);
            await refresh();
            if (sent) toast.success("Enlace reenviado. El anterior ya no sirve.");
            else toast.error("El enlace nuevo quedó creado, pero el correo no salió. Prueba de nuevo en un minuto.");
          }}
        />
      )}
    </SectionCard>
  );
}

function CreateLinkDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (r: { url: string | null; sent: boolean | null; link: AdminLink }) => Promise<void> }) {
  const [f, setF] = useState<LinkForm>(emptyLinkForm());
  const set = (patch: Partial<LinkForm>) => setF((cur) => ({ ...cur, ...patch }));
  const ttlRange = f.withPlan ? LINK_TTL.grant : LINK_TTL.plain;

  return (
    <ReasonDialog
      idPrefix="create-link"
      title="Crear enlace de registro"
      description={f.kind === "fund" ? NOTE_FUND : NOTE_STARTUP}
      submitLabel={f.sendEmail ? "Crear y enviar" : "Crear enlace"}
      busyLabel="Creando…"
      onClose={onClose}
      onSubmit={async (reason) => {
        const payload = buildCreateLinkPayload(f, reason);
        if (isPayloadError(payload)) return payload.error;
        const r = await postSignup(payload);
        if (!r.ok) return r.message;
        const link = (r.body.link ?? {}) as AdminLink & { url?: string; sent?: boolean };
        await onCreated({ url: typeof link.url === "string" ? link.url : null, sent: typeof link.sent === "boolean" ? link.sent : null, link });
        return null;
      }}
    >
      <FormField label="Tipo" htmlFor="link-kind">
        <select
          id="link-kind"
          value={f.kind}
          onChange={(e) => set({ kind: e.target.value as SignupKind })}
          className={SELECT}
        >
          <option value="startup">Startup</option>
          <option value="fund">Fondo</option>
        </select>
      </FormField>
      <FormField label="Nombre del enlace (opcional)" htmlFor="link-label-admin" helpText="Para reconocerlo en la lista. Hasta 60 caracteres.">
        <Input id="link-label-admin" value={f.label} maxLength={60} onChange={(e) => set({ label: e.target.value })} className="h-11" />
      </FormField>
      <div className="flex items-start gap-3 rounded-lg border border-border p-3">
        <input id="link-with-plan" type="checkbox" checked={f.withPlan} onChange={(e) => set({ withPlan: e.target.checked, ttlDays: e.target.checked ? "7" : "30", maxUses: e.target.checked ? "1" : "10" })} className="mt-1 h-5 w-5" />
        <div>
          <label htmlFor="link-with-plan" className="text-sm font-medium text-foreground">Con plan acordado</label>
          <p className="text-xs text-muted-foreground mt-0.5">La persona crea su {f.kind === "fund" ? "fondo" : "startup"} con el plan ya cargado, por un pago acordado fuera de la plataforma.</p>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField label="Vigencia del enlace (días)" htmlFor="link-ttl-admin" helpText={`De ${ttlRange.min} a ${ttlRange.max}.`}>
          <Input id="link-ttl-admin" type="number" inputMode="numeric" min={ttlRange.min} max={ttlRange.max} value={f.ttlDays} onChange={(e) => set({ ttlDays: e.target.value })} className="h-11" />
        </FormField>
        <FormField label="Usos máximos" htmlFor="link-uses-admin" helpText={f.withPlan ? "Los enlaces con plan tienen un techo bajo." : undefined}>
          <Input id="link-uses-admin" type="number" inputMode="numeric" min={1} value={f.maxUses} onChange={(e) => set({ maxUses: e.target.value })} className="h-11" />
        </FormField>
      </div>

      {f.withPlan && (
        <div className="space-y-3 rounded-lg border border-border p-3">
          {f.kind === "startup" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Plan" htmlFor="grant-plan">
                <select id="grant-plan" value={f.plan} onChange={(e) => set({ plan: e.target.value as "basic" | "premium" })} className={SELECT}>
                  <option value="basic">Basic</option>
                  <option value="premium">Premium</option>
                </select>
              </FormField>
              <FormField label="Consultas de IA (opcional)" htmlFor="grant-credits" helpText="Vacío usa las consultas del plan.">
                <Input id="grant-credits" type="number" inputMode="numeric" min={0} value={f.aiCredits} onChange={(e) => set({ aiCredits: e.target.value })} className="h-11" />
              </FormField>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Tope de startups conectadas" htmlFor="grant-cap" helpText={`De 1 a ${MAX_FUND_CAP_IN_LINK}.`}>
                <Input id="grant-cap" type="number" inputMode="numeric" min={1} max={MAX_FUND_CAP_IN_LINK} value={f.connectionCap} onChange={(e) => set({ connectionCap: e.target.value })} className="h-11" />
              </FormField>
              <FormField label="Seats disponibles" htmlFor="grant-seats" helpText="De 0 hasta el tope.">
                <Input id="grant-seats" type="number" inputMode="numeric" min={0} value={f.seatQuota} onChange={(e) => set({ seatQuota: e.target.value })} className="h-11" />
              </FormField>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Vigencia del plan" htmlFor="grant-validity">
              <select id="grant-validity" value={f.validity} onChange={(e) => set({ validity: e.target.value as "months" | "date" })} className={SELECT}>
                <option value="months">En meses desde que se crea</option>
                <option value="date">Hasta una fecha</option>
              </select>
            </FormField>
            {f.validity === "months" ? (
              <FormField label="Meses" htmlFor="grant-months" helpText="De 1 a 24.">
                <Input id="grant-months" type="number" inputMode="numeric" min={1} max={24} value={f.months} onChange={(e) => set({ months: e.target.value })} className="h-11" />
              </FormField>
            ) : (
              <FormField label="Fecha de fin" htmlFor="grant-date" helpText={f.validUntil ? `Hasta el ${formatPlanDate(f.validUntil) ?? f.validUntil} (UTC).` : "Una fecha futura de hasta 24 meses."}>
                <Input id="grant-date" type="date" value={f.validUntil} onChange={(e) => set({ validUntil: e.target.value })} className="h-11" />
              </FormField>
            )}
          </div>
          <FormField label="Referencia del pago" htmlFor="grant-ref" helpText="Entre 3 y 200 caracteres. Por ejemplo, el número de la factura o la transferencia.">
            <Input id="grant-ref" value={f.paymentRef} maxLength={200} onChange={(e) => set({ paymentRef: e.target.value })} className="h-11" />
          </FormField>
        </div>
      )}

      <FormField label="Correo de la persona (opcional)" htmlFor="link-email" helpText="Si lo escribes, el enlace queda atado a ese correo y solo esa persona puede usarlo.">
        <Input id="link-email" type="email" autoComplete="off" value={f.email} onChange={(e) => set({ email: e.target.value })} className="h-11" />
      </FormField>
      <div className="flex items-start gap-3">
        <input id="link-send" type="checkbox" checked={f.sendEmail} onChange={(e) => set({ sendEmail: e.target.checked })} className="mt-1 h-5 w-5" />
        <div>
          <label htmlFor="link-send" className="text-sm text-foreground">Enviar por correo</label>
          <p className="text-xs text-muted-foreground">El correo lleva el enlace y no lo mostramos aquí. Hay una cuota diaria de envíos.</p>
        </div>
      </div>
    </ReasonDialog>
  );
}

function ResendDialog({ link, onClose, onDone }: { link: AdminLink; onClose: () => void; onDone: (sent: boolean) => Promise<void> }) {
  const [email, setEmail] = useState("");
  return (
    <ReasonDialog
      idPrefix="resend-link"
      title="Reenviar enlace"
      description={`Escribe de nuevo el correo ${link.email_hint ?? "del enlace"} para confirmar. El enlace anterior deja de servir y el nuevo se envía a ese correo. Hay una espera de un minuto entre envíos y un máximo de 3.`}
      submitLabel="Reenviar"
      busyLabel="Enviando…"
      onClose={onClose}
      onSubmit={async (reason) => {
        if (!email.trim()) return "Escribe el correo atado al enlace.";
        const r = await postSignup({ action: "resend_signup_link", link_id: link.link_id, email: email.trim(), reason });
        if (!r.ok) return r.message;
        await onDone(!!(r.body.link as { sent?: boolean } | undefined)?.sent);
        return null;
      }}
    >
      <FormField label="Correo" htmlFor="resend-email">
        <Input id="resend-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" />
      </FormField>
    </ReasonDialog>
  );
}

async function copyUrl(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Enlace copiado.");
  } catch {
    toast.error("No pudimos copiar el enlace. Selecciónalo y cópialo a mano.");
  }
}

/** Resultado de crear (o rotar) un enlace: la URL completa se muestra UNA sola vez; con envío por correo no hay URL. */
export function LinkCreatedDialog({ url, sent, onClose, notice }: { url: string | null; sent: boolean | null; onClose: () => void; notice?: string }) {
  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      preventDismiss={!!url}
      title={url ? "Tu enlace está listo" : sent ? "Enlace enviado por correo" : "Enlace creado, pero el correo no salió"}
      description={
        url
          ? "Cópialo ahora. Por seguridad no lo volvemos a mostrar. Si lo pierdes, revoca este enlace y crea otro."
          : sent
            ? "El correo salió a la persona indicada. El enlace no se muestra aquí. Puedes reenviarlo desde la lista, con una espera de un minuto entre envíos."
            : "El enlace quedó activo, pero no pudimos enviar el correo. Reenvíalo desde la lista o revócalo."
      }
      footer={<Button onClick={onClose}>Cerrar</Button>}
    >
      {url && (
        <FormField label="Enlace" htmlFor="admin-created-link">
          <div className="flex flex-col sm:flex-row gap-2">
            <Input id="admin-created-link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="h-11" />
            <Button type="button" variant="outline" onClick={() => void copyUrl(url)}>
              <Copy size={14} className="mr-1" aria-hidden="true" /> Copiar enlace
            </Button>
          </div>
        </FormField>
      )}
      {notice && <p role="status" className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">{notice}</p>}
    </FormDialog>
  );
}
