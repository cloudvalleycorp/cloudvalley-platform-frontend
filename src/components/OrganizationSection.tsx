import { redirectToLogin } from "@/lib/navigation";
import { useEffect, useState } from "react";
import iconStyles from "@/styles/icon.module.css";
import { Users, UserMinus, LogOut, Bell, Crown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { toast } from "sonner";
import {
  DECIDE_MEMBERSHIP_URL,
  LIST_MEMBERSHIP_REQUESTS_URL,
  LIST_USERS_URL,
  REMOVE_MEMBER_URL,
  handleMembershipError,
  type MembershipRequest,
  entityWords,
} from "@/lib/membership";
import { TeamPermissionsPanel } from "@/components/TeamPermissionsPanel";
import { DeletedMembersSection } from "@/components/team/DeletedMembersSection";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE_URL } from "@/lib/apiConfig";
import { BrandName } from "@/components/brand/BrandName";

const MANAGE_USERS_URL = `${API_BASE_URL}/manage-users`;

type OrgMember = {
  user_id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "user" | "investor" | string;
  is_active?: boolean;
  is_owner?: boolean;
  company_id?: string | null;
  company_name?: string | null;
  fund_id?: string | null;
  fund_name?: string | null;
  avatar_url?: string | null;
};

const roleLabel = (r: string) => {
  if (r === "admin") return "Admin";
  if (r === "investor" || r === "user") return "Miembro";
  return r;
};

// Texto del traspaso de dueño por rol. Las consecuencias salen del servidor: decide-membership, invite-member-by-email y
// remove-member exigen dueño en ambos roles; manage-funds (nombre del fondo) y decide-connection (fondo y startup);
// update-metric-privacy exige dueño de la startup; publicar y compartir también lo hace un miembro con permiso.
function ownerDialogText(isFund: boolean, name: string, makeOwner: boolean): string {
  const w = entityWords(isFund);
  if (makeOwner) {
    return isFund
      ? `¿Hacer dueño ${w.ofThe} ${w.noun} a ${name}? Va a poder aprobar solicitudes, invitar por correo, quitar miembros, cambiar el nombre de tu ${w.noun} y decidir las conexiones con startups.`
      : `¿Hacer dueño ${w.ofThe} ${w.noun} a ${name}? Va a poder aprobar solicitudes, invitar por correo, quitar miembros, publicar, compartir y cambiar la privacidad de tu ${w.noun}.`;
  }
  return isFund
    ? `¿Quitar a ${name} como dueño ${w.ofThe} ${w.noun}? Ya no va a poder aprobar solicitudes, invitar por correo, quitar miembros, cambiar el nombre de tu ${w.noun} ni decidir las conexiones con startups.`
    : `¿Quitar a ${name} como dueño ${w.ofThe} ${w.noun}? Ya no va a poder aprobar solicitudes, invitar por correo, quitar miembros ni cambiar la privacidad. Publicar y compartir dependerá de los permisos del equipo.`;
}

export function OrganizationSection() {
  const { user_id, role, is_owner, company_id, refreshSession } = useAuth();

  const [requests, setRequests] = useState<MembershipRequest[]>([]);
  const [busyRequest, setBusyRequest] = useState<string | null>(null);

  const [members, setMembers] = useState<OrgMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [removeTarget, setRemoveTarget] = useState<OrgMember | null>(null);
  const [removing, setRemoving] = useState(false);
  const [ownerBusyId, setOwnerBusyId] = useState<string | null>(null);
  // Hacer o quitar dueño cambia permisos al instante: se confirma antes de enviar.
  const [ownerTarget, setOwnerTarget] = useState<{ member: OrgMember; next: boolean } | null>(null);

  // Un fallo de lectura no es "no hay solicitudes" ni "no hay miembros": se avisa con "Reintentar".
  const [requestsFailure, setRequestsFailure] = useState<{ status: number | null } | null>(null);
  const [membersFailure, setMembersFailure] = useState<{ status: number | null } | null>(null);

  const loadRequests = async () => {
    setRequestsFailure(null);
    try {
      const res = await fetch(LIST_MEMBERSHIP_REQUESTS_URL, { credentials: "include" });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        setRequestsFailure({ status: res.status });
        return;
      }
      const data = await res.json();
      setRequests(Array.isArray(data?.requests) ? data.requests : []);
    } catch {
      setRequestsFailure({ status: null });
    }
  };

  const loadMembers = async () => {
    setLoadingMembers(true);
    setMembersFailure(null);
    try {
      const res = await fetch(LIST_USERS_URL, { credentials: "include" });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        setMembersFailure({ status: res.status });
        return;
      }
      const data = await res.json();
      setMembers(Array.isArray(data?.users) ? data.users : []);
    } catch {
      setMembersFailure({ status: null });
    } finally {
      setLoadingMembers(false);
    }
  };

  useEffect(() => {
    void loadRequests();
    void loadMembers();
  }, []);

  const decide = async (request_id: string, decision: "approve" | "reject") => {
    setBusyRequest(request_id);
    try {
      const res = await fetch(DECIDE_MEMBERSHIP_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id, decision }),
      });
      if (await handleMembershipError(res)) return;
      setRequests((rs) => rs.filter((r) => r.request_id !== request_id));
      toast.success(decision === "approve" ? "Solicitud aprobada" : "Solicitud rechazada");
      // Refrescamos miembros al aprobar (el nuevo aparece en la lista).
      if (decision === "approve") {
        try {
          const res2 = await fetch(LIST_USERS_URL, { credentials: "include" });
          if (res2.ok) {
            const data = await res2.json();
            setMembers(Array.isArray(data?.users) ? data.users : []);
          }
        } catch {
          // silent
        }
      }
    } catch {
      toast.error("No se pudo procesar la solicitud");
    } finally {
      setBusyRequest(null);
    }
  };

  const removeMember = async () => {
    if (!removeTarget) return;
    const leavingSelf = removeTarget.user_id === user_id;
    setRemoving(true);
    try {
      const res = await fetch(REMOVE_MEMBER_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: removeTarget.user_id }),
      });
      if (await handleMembershipError(res)) return;
      if (leavingSelf) {
        // Al salir, el servidor invalida la sesión (una cookie vieja no revive si readmiten a la persona): hay que ingresar de nuevo.
        toast.success(`Saliste de ${role === "investor" ? "la organización" : "la startup"}. Vuelve a ingresar.`);
        redirectToLogin();
        return;
      }
      setMembers((ms) => ms.filter((m) => m.user_id !== removeTarget.user_id));
      toast.success("Miembro eliminado");
      setRemoveTarget(null);
    } catch {
      toast.error(leavingSelf ? "No se pudo salir" : "No se pudo quitar al miembro");
    } finally {
      setRemoving(false);
    }
  };

  const toggleOwner = async (member: OrgMember, nextIsOwner: boolean) => {
    setOwnerBusyId(member.user_id);
    try {
      const res = await fetch(MANAGE_USERS_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: member.user_id, is_owner: nextIsOwner }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        let msg = "No se pudo actualizar.";
        try {
          const data = await res.json();
          msg = data?.error ?? msg;
        } catch {
          // keep default message
        }
        toast.error(msg);
        return;
      }
      setMembers((ms) =>
        ms.map((m) => (m.user_id === member.user_id ? { ...m, is_owner: nextIsOwner } : m))
      );
      toast.success(nextIsOwner ? "Ahora es dueño" : "Ya no es dueño");
      // Si me cambié el owner a mí mismo, la sesión (y el gating del resto de la
      // UI) queda desactualizada hasta refrescarla.
      if (member.user_id === user_id) await refreshSession();
    } catch {
      toast.error("No se pudo actualizar. Revisa tu conexión.");
    } finally {
      setOwnerBusyId(null);
    }
  };

  return (
    <>
    <section className="border border-border rounded-btn bg-surface-card overflow-hidden">
      <div className="px-6 pt-6 pb-4 border-b border-border">
        <div className="flex items-center gap-2">
          <Users size={14} strokeWidth={1.5} className="text-text-secondary" />
          <h2 className="text-base font-medium text-text">
            Miembros {!loadingMembers && members.length > 0 && `(${members.length})`}
          </h2>
        </div>
        <p className="text-xs text-text-secondary mt-1 ml-6">
          Quiénes forman parte de {role === "investor" ? "tu organización" : "tu startup"}.
        </p>
      </div>

      {requestsFailure && (
        <div className="px-6 py-5 border-b border-border">
          <LoadError what="las solicitudes pendientes" status={requestsFailure.status} onRetry={() => void loadRequests()} />
        </div>
      )}

      {requests.length > 0 && (
        <div className="px-6 py-5 border-b border-border">
          <div className="flex items-center gap-2 mb-3">
            <Bell size={12} strokeWidth={1.5} className="text-text-secondary" />
            <h3 className="text-xs font-medium text-text uppercase tracking-normal">
              Solicitudes pendientes ({requests.length})
            </h3>
          </div>
          <ul className="space-y-1">
            {requests.map((r) => (
              <li
                key={r.request_id}
                className="flex items-start gap-3 py-3 border-b border-border last:border-0"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-base font-medium truncate">{r.full_name || r.email}</div>
                  <div className="text-xs text-text-secondary mt-1 truncate">
                    {r.email} · {new Date(r.requested_at).toLocaleDateString("es-AR")}
                  </div>
                </div>
                {is_owner && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyRequest === r.request_id}
                      onClick={() => decide(r.request_id, "reject")}
                    >
                      Rechazar
                    </Button>
                    <Button
                      size="sm"
                      disabled={busyRequest === r.request_id}
                      onClick={() => decide(r.request_id, "approve")}
                    >
                      Aprobar
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="px-6 py-5">
        {!loadingMembers && members.length > 0 && !members.some((m) => m.is_owner) && (
          <p className="text-xs text-text-secondary mb-3 border border-border rounded-btn px-3 py-2 bg-surface-sidebar">
            Todavía no hay ningún dueño asignado. Nadie puede aprobar solicitudes, invitar por
            correo ni editar {role === "investor" ? "esta organización" : "esta startup"} hasta que
            un admin de <BrandName /> le asigne el rol a alguien.
          </p>
        )}
        {loadingMembers ? (
          <LoadingState />
        ) : membersFailure ? (
          <LoadError what="los miembros" status={membersFailure.status} onRetry={() => void loadMembers()} />
        ) : members.length === 0 ? (
          <p className="text-base text-text-secondary">No hay miembros para mostrar.</p>
        ) : (
          <ul className="space-y-1">
            {members.map((m) => {
              const isMe = m.user_id === user_id;
              return (
                <li
                  key={m.user_id}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 py-3 border-b border-border last:border-0"
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <Avatar className="h-8 w-8 shrink-0">
                      <AvatarImage src={m.avatar_url ?? undefined} alt="" />
                      <AvatarFallback className="text-xs font-medium">
                        {(m.full_name || m.email || "?").trim().slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-medium truncate">
                          {m.full_name || m.email}
                        </span>
                        {isMe && (
                          <span className="text-xs uppercase tracking-normal text-text-secondary">
                            Tú
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-text-secondary mt-1 truncate">
                        {m.email}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                    {/* "Dueño" y el rol son privilegios independientes: la insignia
                        de dueño se suma al rol, y solo se omite el rol de fundador
                        ordinario ("user" o "investor") de un dueño para no repetir "Dueño" + "Miembro". */}
                    {m.is_owner && (
                      <Badge className="shrink-0 gap-1 text-xs font-medium">
                        <Crown className={iconStyles.icon} />
                        Dueño
                      </Badge>
                    )}
                    {!(m.is_owner && (m.role === "user" || m.role === "investor")) && (
                      <Badge variant="secondary" className="shrink-0 text-xs font-medium">
                        {roleLabel(m.role)}
                      </Badge>
                    )}
                    {is_owner && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="shrink-0 text-text-secondary hover:text-text"
                        disabled={ownerBusyId === m.user_id}
                        onClick={() => setOwnerTarget({ member: m, next: !m.is_owner })}
                        title={m.is_owner ? "Quitar dueño" : "Hacer dueño"}
                        aria-label={m.is_owner ? "Quitar dueño" : "Hacer dueño"}
                      >
                        <Crown size={14} strokeWidth={1.5} fill={m.is_owner ? "currentColor" : "none"} />
                      </Button>
                    )}
                    {!isMe && is_owner && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="shrink-0 text-text-secondary hover:text-danger"
                        onClick={() => setRemoveTarget(m)}
                        title={`Quitar de la ${role === "investor" ? "organización" : "startup"}`}
                        aria-label={`Quitar a ${m.full_name || m.email} de la ${role === "investor" ? "organización" : "startup"}`}
                      >
                        <UserMinus size={14} strokeWidth={1.5} />
                      </Button>
                    )}
                    {isMe && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="shrink-0 text-text-secondary hover:text-danger"
                        onClick={() => setRemoveTarget(m)}
                        title={`Salir de ${role === "investor" ? "la organización" : "la startup"}`}
                        aria-label={`Salir de ${role === "investor" ? "la organización" : "la startup"}`}
                      >
                        <LogOut size={14} strokeWidth={1.5} />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmationDialog
        open={!!ownerTarget}
        onOpenChange={(open) => !open && setOwnerTarget(null)}
        title={ownerTarget?.next ? "Hacer dueño" : "Quitar dueño"}
        description={
          ownerTarget
            ? ownerDialogText(role === "investor", ownerTarget.member.full_name || ownerTarget.member.email, ownerTarget.next)
            : ""
        }
        confirmLabel={ownerTarget?.next ? "Hacer dueño" : "Quitar dueño"}
        busy={ownerBusyId !== null}
        onConfirm={async () => {
          if (!ownerTarget) return;
          const { member, next } = ownerTarget;
          await toggleOwner(member, next);
          setOwnerTarget(null);
        }}
      />

      <ConfirmationDialog
        open={!!removeTarget}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title={
          removeTarget?.user_id === user_id
            ? `Salir de ${role === "investor" ? "la organización" : "la startup"}`
            : "Quitar miembro"
        }
        description={
          removeTarget?.user_id === user_id ? (
            <>
              ¿Salir de {role === "investor" ? "esta organización" : "esta startup"}? Vas a perder acceso
              hasta que te unas de nuevo o crees una propia.
            </>
          ) : (
            <>
              ¿Quitar a{" "}
              <span className="text-text font-medium">
                {removeTarget?.full_name || removeTarget?.email}
              </span>{" "}
              de la {role === "investor" ? "organización" : "startup"}? Podrá volver a solicitar unirse más
              tarde.
            </>
          )
        }
        confirmLabel={removeTarget?.user_id === user_id ? "Salir" : "Quitar"}
        variant="destructive"
        busy={removing}
        onConfirm={removeMember}
      />
    </section>
    {/* D70, D72: solo el dueño de una startup decide qué pueden hacer los miembros (el servidor lo exige igual). */}
    {is_owner && <div className="mt-8 empty:hidden"><DeletedMembersSection audience={role === "investor" ? "fund" : "startup"} /></div>}
    {role === "user" && is_owner && company_id && <div className="mt-8"><TeamPermissionsPanel companyId={company_id} /></div>}
    </>
  );
}