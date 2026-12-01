import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, CardRow, CardRows } from "@/components/ds";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { LoadError } from "@/components/LoadError";
import { LIST_USERS_URL, REMOVE_MEMBER_URL } from "@/lib/membership";
import { formatPurgeDate } from "@/lib/dataAccount";
import { redirectToLogin } from "@/lib/navigation";

// ADR-0038: quien eliminó su cuenta sigue en el equipo durante los 30 días, y el dueño (o el admin) puede quitarle el acceso antes de que la recupere.
// El servidor decide quién ve la lista (`deleted_members` solo para dueño y admin) y quién puede revocar.

export type DeletedMember = { user_id: string; email: string | null; full_name: string | null; purge_after: string | null };
type Audience = "startup" | "fund" | "admin";

const PLACE: Record<Audience, string> = { startup: "tu startup", fund: "tu fondo", admin: "su organización" };
/** Estado de la lista: sin proveedor de consultas a propósito, para poder vivir dentro de la sección de equipo y de Admin. */
function useDeletedMembers() {
  const [state, setState] = useState<{ members: DeletedMember[]; errorStatus: number | null | undefined }>({ members: [], errorStatus: undefined });
  const load = useCallback(async () => {
    try {
      const res = await fetch(LIST_USERS_URL, { credentials: "include" });
      if (!res.ok) return setState({ members: [], errorStatus: res.status });
      const data = (await res.json()) as { deleted_members?: unknown };
      setState({ members: Array.isArray(data?.deleted_members) ? (data.deleted_members as DeletedMember[]) : [], errorStatus: undefined });
    } catch {
      setState({ members: [], errorStatus: null });
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { ...state, reload: load };
}

export function DeletedMembersSection({ audience }: { audience: Audience }) {
  const { members, errorStatus, reload } = useDeletedMembers();
  const [target, setTarget] = useState<DeletedMember | null>(null);
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);
  const place = PLACE[audience];

  const revoke = async () => {
    if (!target || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    try {
      const res = await fetch(REMOVE_MEMBER_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: target.user_id }),
      });
      if (res.status === 401) return redirectToLogin();
      const data = (await res.json().catch(() => null)) as { revoked?: unknown; error?: unknown } | null;
      // Solo es un éxito si el servidor dice que revocó. Si la persona recuperó su cuenta entre medio, la lista se vuelve a leer.
      if (res.ok && data?.revoked === true) {
        toast.success(`Quitaste el acceso. Puede recuperar su cuenta, pero sin ${place}.`);
      } else if (res.ok) {
        toast.success("La persona ya había recuperado su cuenta: la quitaste como a cualquier miembro.");
      } else {
        toast.error(typeof data?.error === "string" ? data.error : "No pudimos quitar el acceso. Prueba de nuevo.");
      }
      setTarget(null);
      await reload();
    } catch {
      toast.error("No pudimos conectar con el servidor. Prueba de nuevo.");
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  // Un fallo no es "no hay cuentas eliminadas": quien administra tiene que enterarse de que no pudo verlas.
  if (errorStatus !== undefined) {
    return errorStatus === 401 ? null : <LoadError what="las cuentas eliminadas" status={errorStatus} onRetry={() => void reload()} className="p-4" />;
  }
  if (members.length === 0) return null;

  return (
    <section aria-labelledby="deleted-members-title" className="space-y-3">
      <div>
        <h3 id="deleted-members-title" className="text-md font-medium text-text-secondary">
          Cuentas eliminadas
        </h3>
        <p className="mt-1 text-base text-text-secondary">
          Eliminaron su cuenta y todavía pueden recuperarla. Si la recuperan, vuelven a {place}, salvo que les quites el acceso.
        </p>
      </div>
      <Card>
        <CardRows aria-label="Cuentas eliminadas">
          {members.map((m) => {
            const name = m.full_name || m.email || "Persona sin nombre";
            const until = formatPurgeDate(m.purge_after);
            return (
              <CardRow key={m.user_id}>
                <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-medium">{name}</span>
                      <Badge variant="warning">Cuenta eliminada</Badge>
                    </div>
                    <div className="mt-1 break-words text-xs text-text-secondary">
                      {m.email && m.full_name ? `${m.email}. ` : ""}
                      {until ? `Puede recuperarla hasta el ${until}.` : "Puede recuperarla durante 30 días."}
                    </div>
                  </div>
                  <Button size="sm" variant="secondary" className="shrink-0" aria-label={`Quitar el acceso a ${name}`} onClick={() => setTarget(m)}>
                    Quitar acceso
                  </Button>
                </div>
              </CardRow>
            );
          })}
        </CardRows>
      </Card>
      <ConfirmationDialog
        open={!!target}
        onOpenChange={(o) => !o && !busy && setTarget(null)}
        title="Quitar el acceso"
        description={`${target?.full_name || target?.email || "Esta persona"} podrá recuperar su cuenta, pero sin ${place}. Los datos que cargó se conservan. No se puede deshacer; para que vuelva habrá que invitarla de nuevo.`}
        confirmLabel="Quitar acceso"
        onConfirm={() => void revoke()}
        variant="destructive"
        busy={busy}
      />
    </section>
  );
}
