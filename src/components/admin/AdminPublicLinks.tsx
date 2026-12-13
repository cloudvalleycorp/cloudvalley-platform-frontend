import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/EmptyState";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { ReasonDialog } from "@/components/ReasonDialog";
import { SectionCard } from "@/components/SectionCard";
import { LINKS_KEY, LinkCreatedDialog } from "@/components/admin/AdminSignupLinks";
import { useSignupOverview } from "@/components/admin/AdminSignupBlocks";
import {
  KIND_LABEL,
  LINK_STATUS_ADMIN,
  PUBLIC_LINK_TTL_DEFAULT,
  activePublicLink,
  buildPublicLinkPayload,
  fetchAdminLinks,
  isPublicLink,
  postSignup,
  type AdminLink,
  type SignupKind,
} from "@/lib/adminSignup";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { isPayloadError } from "@/lib/platformSettings";

// Enlace público de registro: UNO por tipo, permanente, publicado en el botón de la landing. Se muestra la URL completa una sola vez
// (al crear o rotar). Los frenos son el interruptor de apertura, el tope diario y Turnstile, no el enlace. Contrato: ver `adminSignup.ts`.

const ROTATE_NOTICE = "Actualiza el botón de la landing con el enlace nuevo. El anterior ya no sirve.";
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-AR") : "Sin dato");
const KINDS: SignupKind[] = ["startup", "fund"];

type Flow = { mode: "create" | "rotate" | "revoke"; kind: SignupKind; link: AdminLink | null };

function PublicLinkPanel({ kind, link, onFlow }: { kind: SignupKind; link: AdminLink | null; onFlow: (f: Flow) => void }) {
  const overview = useSignupOverview();
  const settings = overview.data?.signup[kind];
  return (
    <div className="rounded-btn border border-border p-3 space-y-2" data-testid={`public-link-${kind}`}>
      <h3 className="text-base font-medium text-text">{KIND_LABEL[kind]}</h3>
      {link ? (
        <>
          <p className="text-base text-text">
            {LINK_STATUS_ADMIN[link.status] ?? link.status} · {link.uses} {link.uses === 1 ? "uso acumulado" : "usos acumulados"} · vence el {fmt(link.expires_at)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => onFlow({ mode: "rotate", kind, link })} aria-label={`Rotar el enlace público de ${KIND_LABEL[kind].toLowerCase()}`}>
              Rotar
            </Button>
            <Button size="sm" variant="danger" onClick={() => onFlow({ mode: "revoke", kind, link })} aria-label={`Revocar el enlace público de ${KIND_LABEL[kind].toLowerCase()}`}>
              Revocar
            </Button>
          </div>
        </>
      ) : (
        <EmptyState
          icon={Globe}
          title="No hay un enlace público activo."
          description="Aquí verás el enlace que usa la landing, con sus usos y su vencimiento. Sin él, la landing no puede llevar al registro."
          action={{ label: "Crear enlace público", onClick: () => onFlow({ mode: "create", kind, link: null }) }}
          bordered={false}
          className="p-4"
        />
      )}
      <p className="text-xs text-text-secondary">
        Frenos: registro {settings ? (settings.open ? "abierto" : "cerrado") : "sin dato"}, tope diario {settings ? settings.daily_cap : "sin dato"} y Turnstile{" "}
        {overview.data ? (overview.data.turnstile.verified ? "verificado" : "sin verificar") : "sin dato"}.
      </p>
    </div>
  );
}

export function AdminPublicLinksCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: LINKS_KEY, queryFn: fetchAdminLinks, staleTime: 15_000, retry: retryUnlessClientError });
  const [flow, setFlow] = useState<Flow | null>(null);
  const [shown, setShown] = useState<{ url: string; rotated: boolean } | null>(null);
  const [ttl, setTtl] = useState(String(PUBLIC_LINK_TTL_DEFAULT));
  useUnauthorizedRedirect(errorStatus(q.error));
  const links = q.data?.links ?? [];
  const refresh = () => qc.invalidateQueries({ queryKey: LINKS_KEY });
  const open = (f: Flow) => {
    setTtl(String(PUBLIC_LINK_TTL_DEFAULT));
    setFlow(f);
  };

  // Crear y rotar son UNA sola llamada: al rotar, el servidor crea el nuevo y revoca el anterior en la misma transacción.
  const create = async (kind: SignupKind, reason: string, rotate: boolean): Promise<{ url: string } | string> => {
    const payload = buildPublicLinkPayload(kind, ttl, reason, rotate);
    if (isPayloadError(payload)) return payload.error;
    const r = await postSignup(payload);
    if (!r.ok) return r.message;
    const url = (r.body.link as { url?: unknown } | undefined)?.url;
    return typeof url === "string" ? { url } : "El servidor creó el enlace pero no devolvió la URL. Revócalo y crea otro.";
  };

  return (
    <SectionCard
      padding="sm"
      title="Enlace público de registro"
      description="Un solo enlace permanente por tipo, publicado en la landing. Cualquiera que lo abra puede registrarse mientras el registro esté abierto."
    >
      {q.isLoading ? (
        <LoadingCard lines={2} />
      ) : q.isError || !q.data ? (
        <LoadError what="los enlaces públicos" status={errorStatus(q.error)} onRetry={() => void q.refetch()} forbiddenHint="Solo un admin puede verlos." bordered={false} className="p-4" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {KINDS.map((k) => (
            <PublicLinkPanel key={k} kind={k} link={activePublicLink(links.filter(isPublicLink), k)} onFlow={open} />
          ))}
        </div>
      )}

      {flow && flow.mode !== "revoke" && (
        <ReasonDialog
          size="narrow"
          idPrefix="public-link"
          title={flow.mode === "rotate" ? `Rotar el enlace público de ${KIND_LABEL[flow.kind].toLowerCase()}` : `Crear el enlace público de ${KIND_LABEL[flow.kind].toLowerCase()}`}
          description={
            flow.mode === "rotate"
              ? `Se crea un enlace nuevo y se revoca el anterior. ${ROTATE_NOTICE}`
              : "Sin plan, sin correo y sin tope de usos. Los frenos son el interruptor de apertura, el tope diario y Turnstile."
          }
          submitLabel={flow.mode === "rotate" ? "Rotar enlace" : "Crear enlace público"}
          busyLabel="Guardando…"
          onClose={() => setFlow(null)}
          onSubmit={async (reason) => {
            const made = await create(flow.kind, reason, flow.mode === "rotate");
            if (typeof made === "string") return made;
            setShown({ url: made.url, rotated: flow.mode === "rotate" });
            setFlow(null);
            await refresh();
            return null;
          }}
        >
          <FormField label="Vigencia (días)" htmlFor="public-ttl" helpText="Larga y editable. Cuando venza, rota el enlace y actualiza la landing.">
            <Input id="public-ttl" type="number" inputMode="numeric" min={1} value={ttl} onChange={(e) => setTtl(e.target.value)} />
          </FormField>
        </ReasonDialog>
      )}

      {flow?.mode === "revoke" && flow.link && (
        <ReasonDialog
          size="narrow"
          idPrefix="public-revoke"
          title={`Revocar el enlace público de ${KIND_LABEL[flow.kind].toLowerCase()}`}
          description="El enlace deja de servir y el botón de la landing deja de funcionar hasta que crees uno nuevo. Queda registrado con tu motivo."
          submitLabel="Revocar enlace"
          submitVariant="destructive"
          onClose={() => setFlow(null)}
          onSubmit={async (reason) => {
            const r = await postSignup({ action: "revoke_signup_link", link_id: flow.link!.link_id, reason });
            if (!r.ok) return r.message;
            toast.success("Enlace revocado.");
            await refresh();
            setFlow(null);
            return null;
          }}
        />
      )}

      {shown && <LinkCreatedDialog url={shown.url} sent={null} onClose={() => setShown(null)} notice={shown.rotated ? ROTATE_NOTICE : "Publica este enlace en el botón de la landing."} />}
    </SectionCard>
  );
}
