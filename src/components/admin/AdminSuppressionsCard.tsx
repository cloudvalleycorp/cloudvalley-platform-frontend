import { useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MailX, Plus } from "lucide-react";
import { Button } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/EmptyState";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { ReasonDialog } from "@/components/ReasonDialog";
import { SectionCard } from "@/components/SectionCard";
import { redirectToLogin } from "@/lib/navigation";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { isValidEmailFormat, EMAIL_FORMAT_MESSAGE } from "@/lib/email";
import { getManagePlans, postManagePlans } from "@/lib/plans";

// Lista "no volver a escribir" (D119) en /admin/plans. Solo admin. El servidor guarda solo el hash del correo: el listado no muestra correos y para
// saber si uno está se usa la consulta por correo. Contrato: manage-plans GET entity=email_suppressions y las acciones check/add/remove
// (docs/despliegue/contrato-aceptacion.md, sección 9).

export type Suppression = { suppression_id: string; source: string | null; reason: string | null; actor_uid: string | null; created_at: string | null };
type Page = { suppressions?: Suppression[]; total?: number; next_cursor?: string | null };

const KEY = ["admin-email-suppressions"] as const;
const PAGE_SIZE = 20;
const SOURCE_LABEL: Record<string, string> = { admin: "Agregado por el equipo", rejected: "Rechazó una invitación" };
export const REASON_WITHOUT_EMAIL = "No escribas correos en el motivo.";
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-AR") : "Sin dato");

export function AdminSuppressionsCard() {
  const q = useInfiniteQuery({
    queryKey: KEY,
    queryFn: async ({ pageParam }) => (await getManagePlans({ entity: "email_suppressions", limit: String(PAGE_SIZE), ...(pageParam ? { after: pageParam } : {}) })) as Page,
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.next_cursor || undefined,
    retry: retryUnlessClientError,
  });
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Suppression | null>(null);
  const [email, setEmail] = useState("");
  const [lookup, setLookup] = useState("");
  const [checking, setChecking] = useState(false);
  const [lookupResult, setLookupResult] = useState<{ text: string; found: Suppression | null; error?: boolean } | null>(null);

  const pages = q.data?.pages ?? [];
  const supported = pages.length > 0 && Array.isArray(pages[0].suppressions);
  const items = pages.flatMap((p) => p.suppressions ?? []);
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checking) return;
    if (!isValidEmailFormat(lookup)) {
      setLookupResult({ text: EMAIL_FORMAT_MESSAGE, found: null, error: true });
      return;
    }
    setChecking(true);
    setLookupResult(null);
    const res = await postManagePlans({ action: "check_email_suppression", email: lookup.trim() });
    setChecking(false);
    if (res.status === 401) redirectToLogin();
    if (!res.ok) {
      setLookupResult({ text: res.message, found: null, error: true });
      return;
    }
    const body = res.body as { suppressed?: boolean; suppression?: Suppression | null };
    setLookupResult(body.suppressed ? { text: "Ese correo está en la lista.", found: body.suppression ?? null } : { text: "Ese correo no está en la lista.", found: null });
  };

  return (
    <SectionCard
      padding="sm"
      title="No enviar invitaciones"
      description="Correos que no reciben invitaciones ni enlaces de plan. Los correos de acceso siguen saliendo. No se muestran las direcciones: consulta una por su correo."
      action={
        supported && (
          <Button size="sm" variant="secondary" onClick={() => { setEmail(""); setAdding(true); }}>
            <Plus size={14} aria-hidden="true" /> Agregar correo
          </Button>
        )
      }
    >
      {q.isLoading ? (
        <LoadingCard lines={2} />
      ) : q.isError && !supported ? (
        <LoadError what="la lista de no enviar invitaciones" status={errorStatus(q.error)} onRetry={() => void q.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : !supported ? (
        <EmptyState icon={MailX} title="El servidor todavía no ofrece esta lista." description="Aquí verás los correos que no reciben invitaciones. Aparecerán cuando el servidor tenga esta función." bordered={false} className="p-6" />
      ) : (
        <div className="space-y-4">
          <form onSubmit={check} noValidate className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1">
              <FormField label="Consultar un correo" htmlFor="suppression-lookup">
                <Input id="suppression-lookup" type="email" autoComplete="off" value={lookup} onChange={(e) => { setLookup(e.target.value); setLookupResult(null); }} />
              </FormField>
            </div>
            <Button type="submit" variant="secondary" disabled={checking || !lookup.trim()}>
              {checking ? "Consultando…" : "Consultar"}
            </Button>
          </form>
          {lookupResult && (
            <div role={lookupResult.error ? "alert" : "status"} className="flex flex-wrap items-center gap-2 text-base">
              <span className={lookupResult.error ? "text-danger" : "text-text"}>{lookupResult.text}</span>
              {lookupResult.found && (
                <Button size="sm" variant="danger" onClick={() => setRemoving(lookupResult.found)}>
                  Quitar de la lista
                </Button>
              )}
            </div>
          )}
          <p className="text-base text-text-secondary" data-testid="suppression-total">Total: {pages[0].total ?? items.length}</p>
          {items.length === 0 ? (
            <EmptyState icon={MailX} title="La lista está vacía." description="Aquí verás los correos que no reciben invitaciones, para respetar a quien no quiere recibirlas." action={{ label: "Agregar el primer correo", onClick: () => { setEmail(""); setAdding(true); } }} bordered={false} className="p-6" />
          ) : (
            <ul className="divide-y divide-border" aria-label="Correos en la lista">
              {items.map((s) => (
                <li key={s.suppression_id} className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-base">
                  <div className="min-w-0">
                    <p className="text-text break-words">{s.reason || "Sin motivo"}</p>
                    <p className="text-xs text-text-secondary">
                      {SOURCE_LABEL[s.source ?? ""] ?? s.source ?? "Sin dato"} · {fmt(s.created_at)} · {s.suppression_id.slice(0, 8)}
                    </p>
                  </div>
                  <Button size="sm" variant="danger" onClick={() => setRemoving(s)} aria-label={`Quitar ${s.suppression_id.slice(0, 8)} de la lista`}>
                    Quitar
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {q.isError && <LoadError what="más correos" status={errorStatus(q.error)} onRetry={() => void q.fetchNextPage()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />}
          {q.hasNextPage && (
            <Button variant="secondary" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>
              {q.isFetchingNextPage ? "Cargando…" : "Ver más"}
            </Button>
          )}
        </div>
      )}

      {adding && (
        <ReasonDialog
          size="narrow"
          idPrefix="suppression-add"
          title="Agregar a la lista"
          description={`Ese correo deja de recibir invitaciones. ${REASON_WITHOUT_EMAIL}`}
          submitLabel="Agregar"
          onClose={() => setAdding(false)}
          onSubmit={async (reason) => {
            if (!isValidEmailFormat(email)) return EMAIL_FORMAT_MESSAGE;
            if (reason.includes("@")) return REASON_WITHOUT_EMAIL;
            const res = await postManagePlans({ action: "add_email_suppression", email: email.trim(), reason });
            if (res.status === 401) redirectToLogin();
            if (!res.ok) return res.message;
            await refresh();
            toast.success((res.body as { created?: boolean }).created === false ? "Ese correo ya estaba en la lista." : "Correo agregado a la lista.");
            setAdding(false);
            return null;
          }}
        >
          <FormField label="Correo" htmlFor="suppression-add-email">
            <Input id="suppression-add-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
          </FormField>
        </ReasonDialog>
      )}

      {removing && (
        <ReasonDialog
          size="narrow"
          idPrefix="suppression-remove"
          title="Quitar de la lista"
          description={`Ese correo podrá volver a recibir invitaciones. ${REASON_WITHOUT_EMAIL}`}
          submitLabel="Quitar"
          submitVariant="destructive"
          onClose={() => setRemoving(null)}
          onSubmit={async (reason) => {
            if (reason.includes("@")) return REASON_WITHOUT_EMAIL;
            const res = await postManagePlans({ action: "remove_email_suppression", suppression_id: removing.suppression_id, reason });
            if (res.status === 401) redirectToLogin();
            if (!res.ok) return res.message;
            await refresh();
            toast.success((res.body as { removed?: boolean }).removed === false ? "Ese correo ya no estaba en la lista." : "Correo quitado de la lista.");
            setLookupResult(null);
            setRemoving(null);
            return null;
          }}
        />
      )}
    </SectionCard>
  );
}
