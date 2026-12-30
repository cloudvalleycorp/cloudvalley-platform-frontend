import { redirectToLogin } from "@/lib/navigation";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useSessionPoll } from "@/hooks/useSessionPoll";
import { ActionLink, Button, Card, TextField } from "@/components/ds";
import { toast } from "sonner";
import {
  REQUEST_MEMBERSHIP_URL,
  DECIDE_INVITATION_URL,
  LIST_MY_INVITATIONS_URL,
  rememberPendingMembership,
  forgetPendingMembership,
  getPendingMembership,
  entityWords,
  extractJoinCode,
  MEMBERSHIP_INTENT_KEY,
  MEMBERSHIP_INTENT_TTL_MS,
  type PendingInvitation,
} from "@/lib/membership";
import { useAuth } from "@/contexts/AuthContext";
import { AuthLinks, AuthTitle } from "@/components/brand/AuthShell";
import { planContactMailto } from "@/lib/plans";
import { CreateOwnOrganization, useCanCreateOwn } from "@/components/onboarding/CreateOwnOrganization";

type Mode = "menu" | "join";

export function NoMembershipScreen({
  role,
  email,
  onDismiss,
}: {
  role: "user" | "investor";
  email: string | null;
  onDismiss?: () => void;
}) {
  const { refreshSession, company_id, fund_id } = useAuth();
  const w = entityWords(role === "investor");
  // `onboarding.can_create` de get-session: si el servidor deja crear, se ofrece "Crear mi ..."; si no, registro cerrado y contacto.
  const canCreate = useCanCreateOwn(role) !== null;
  // D108: no hay alta por autoservicio. "Unirme con un código" de las otras pantallas llega con ?join=1.
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<Mode>(searchParams.get("join") === "1" ? "join" : "menu");
  const [joinCode, setJoinCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [joinSent, setJoinSent] = useState(false);
  // Backend's actual response text for a failed join attempt — shown persistently
  // next to the form instead of only as a toast, which is easy to miss when the
  // submit was triggered automatically (from an intent) rather than by a click.
  const [joinNote, setJoinNote] = useState<string | null>(null);
  // Epoch ms when another join attempt is allowed again — each request-membership
  // call can trigger a notification email to the org's existing members, so repeated
  // clicks on "Reintentar" shouldn't be able to spam them. Persisted per code (not
  // just in-memory) since the cooldown is measured in hours — a page reload can't
  // reset it.
  const [retryAt, setRetryAtState] = useState(0);
  // Guarda contra doble envío (por ejemplo, el efecto doble de StrictMode) mientras una solicitud sigue en vuelo.
  const inFlight = useRef(false);
  const [, forceTick] = useState(0);

  // Invitaciones por mail pendientes — coexisten con el flujo de join-by-code,
  // no lo reemplazan (alguien puede tener ambas cosas al mismo tiempo).
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [loadingInvitations, setLoadingInvitations] = useState(true);
  const [decidingInvitationId, setDecidingInvitationId] = useState<string | null>(null);

  const RETRY_COOLDOWN_MS = 60 * 60 * 1000; // 1h

  const retryKey = (code: string) => `cv:join_retry_at:${code.trim().toUpperCase()}`;

  const readRetryAt = (code: string): number => {
    try {
      const raw = localStorage.getItem(retryKey(code));
      const at = raw ? Number(raw) : 0;
      return Number.isFinite(at) ? at : 0;
    } catch {
      return 0;
    }
  };

  const loadRetryAt = (code: string) => setRetryAtState(readRetryAt(code));

  const markRetryAt = (code: string) => {
    const at = Date.now() + RETRY_COOLDOWN_MS;
    try {
      localStorage.setItem(retryKey(code), String(at));
    } catch {
      // ignore storage errors
    }
    setRetryAtState(at);
  };

  // Solicitud ya enviada: se refresca la sesión sola (cada tanto y al volver a la pestaña),
  // así quien fue aceptado entra sin apretar nada.
  useSessionPoll(mode === "join" && joinSent);
  useEffect(() => {
    if (company_id || fund_id) forgetPendingMembership();
  }, [company_id, fund_id]);

  const retrySecondsLeft = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
  const retryLabel = (() => {
    if (retrySecondsLeft <= 0) return null;
    const h = Math.floor(retrySecondsLeft / 3600);
    const m = Math.ceil((retrySecondsLeft % 3600) / 60);
    if (h > 0) return `${h}h ${m}min`;
    if (retrySecondsLeft > 60) return `${m}min`;
    return `${retrySecondsLeft}s`;
  })();

  useEffect(() => {
    if (joinCode) loadRetryAt(joinCode);
  }, [joinCode]);

  useEffect(() => {
    (async () => {
      setLoadingInvitations(true);
      try {
        const res = await fetch(LIST_MY_INVITATIONS_URL, { credentials: "include" });
        // Deliberately no redirect-to-login on 401 here: this tray is a secondary,
        // best-effort fetch — the real session check already happened in
        // AppLayout/AuthContext before this component could even mount. Treating
        // a failure here as "log out and reload" caused a redirect loop: this
        // request 401s → hard reload to /login → session is actually fine →
        // bounces back to /portfolio → this effect runs again → 401 again.
        if (!res.ok) {
          setInvitations([]);
          return;
        }
        const data = await res.json();
        setInvitations(Array.isArray(data?.invitations) ? data.invitations : []);
      } catch {
        setInvitations([]);
      } finally {
        setLoadingInvitations(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (retryAt <= Date.now()) return;
    // Hour-long cooldown — a coarse tick is enough to keep the label fresh.
    const id = setInterval(() => forceTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, [retryAt]);

  // Consume intent saved during PublicInvite to pre-fill this screen.
  useEffect(() => {
    // A real pending request (already sent to the backend) is a stronger signal than
    // an old PublicInvite intent, and takes priority — otherwise a stale intent
    // from a much earlier attempt could hide the fact that a join request is already
    // sitting there waiting for approval.
    const pending = getPendingMembership();
    if (pending) {
      try {
        localStorage.removeItem(MEMBERSHIP_INTENT_KEY);
      } catch {
        // ignore
      }
      setJoinCode(pending.code);
      setMode("join");
      setJoinSent(true);
      return;
    }

    // Sin el correo cargado no se puede comprobar de quién es la intención: se espera (el efecto vuelve a correr con el correo).
    if (!email) return;
    try {
      const raw = localStorage.getItem(MEMBERSHIP_INTENT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // role === null comes from CodeInvite, which doesn't know ahead of time
        // which role the join code resolves to server-side — accept it regardless
        // of which role's screen mounted.
        // La intención vence a la hora y solo vale para el correo con el que se pidió: otra persona en el mismo navegador no la hereda.
        const fresh = typeof parsed?.savedAt === "number" && Date.now() - parsed.savedAt <= MEMBERSHIP_INTENT_TTL_MS;
        const sameEmail = typeof parsed?.email === "string" && !!email && parsed.email === email.trim().toLowerCase();
        if (fresh && sameEmail && (parsed?.role === role || parsed?.role === null)) {
          const intent = parsed.intent;
          localStorage.removeItem(MEMBERSHIP_INTENT_KEY);
          if (intent?.kind === "join" && intent.code) {
            setJoinCode(intent.code);
            setMode("join");
            // Auto-submit membership request so the user actually appears
            // in the target org without an extra manual click.
            void autoSubmitJoin(intent.code);
          }
        } else {
          localStorage.removeItem(MEMBERSHIP_INTENT_KEY);
        }
      }
    } catch {
      // ignore
    }
  }, [role, email]);

  const sendJoinRequest = async (code: string) => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) return;
    // Read the cooldown straight from storage rather than the retrySecondsLeft/retryAt
    // state, which could still be stale right after joinCode changes in the same tick
    // (e.g. the auto-submit-from-intent path sets joinCode and calls this synchronously,
    // before the state-loading effect has run).
    if (readRetryAt(trimmed) > Date.now()) {
      setRetryAtState(readRetryAt(trimmed));
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setJoinNote(null);
    // El enfriamiento se marca solo cuando el servidor confirma el envío: un fallo no bloquea el reintento una hora.
    try {
      const res = await fetch(REQUEST_MEMBERSHIP_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ join_code: trimmed }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        // Show whatever the backend actually says (an already-pending request, an
        // invalid code, or a rate limit) persistently, instead of a toast that can
        // be missed and leaves the user staring at the same empty-looking form.
        // 429 is the backend's own per-user throttle on request-membership, on top
        // of the hour-long per-code cooldown already enforced above.
        let message = res.status === 403 ? "No autorizado." : "No se pudo enviar la solicitud.";
        if (res.status === 400 || res.status === 403 || res.status === 429) {
          try {
            const data = await res.json();
            message = data?.error ?? message;
          } catch {
            // keep default message
          }
        }
        setJoinNote(message);
        return;
      }
      markRetryAt(trimmed);
      setJoinSent(true);
      rememberPendingMembership(trimmed);
      toast.success("Solicitud enviada");
    } catch {
      setJoinNote("No se pudo enviar la solicitud. Revisa tu conexión.");
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const autoSubmitJoin = sendJoinRequest;
  const submitJoin = () => sendJoinRequest(joinCode);

  const decideInvitation = async (invitation: PendingInvitation, decision: "accept" | "decline") => {
    setDecidingInvitationId(invitation.invitation_id);
    try {
      const res = await fetch(DECIDE_INVITATION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitation_id: invitation.invitation_id, decision }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        let message = "No se pudo procesar la invitación.";
        try {
          const data = await res.json();
          message = data?.error ?? message;
        } catch {
          // keep default message
        }
        toast.error(message);
        return;
      }
      if (decision === "accept") {
        // El company_id/fund_id nuevo vive en Firestore pero todavía no en la
        // cookie hasta refrescar la sesión.
        await refreshSession();
        window.location.assign("/");
        return;
      }
      setInvitations((invs) => invs.filter((i) => i.invitation_id !== invitation.invitation_id));
      toast.success(`No te uniste a ${invitation.target_name}`);
    } catch {
      toast.error("No se pudo procesar la invitación. Revisa tu conexión.");
    } finally {
      setDecidingInvitationId(null);
    }
  };

  // Un solo botón lleno por vista. Con invitaciones por correo, la primera es la acción principal y el código pasa a enlace.
  const hasInvitations = !loadingInvitations && invitations.length > 0;
  const pending = joinSent;

  return (
    <div className="w-full max-w-surface-sm mx-auto px-6 pt-page-offset pb-12 animate-fade-in">

      {pending ? (
        <div role="status" aria-live="polite">
          <AuthTitle long title="Tu solicitud está pendiente" subtitle={`Un miembro de ${w.a} ${w.noun} la tiene que aprobar. Te avisamos cuando te acepten. Esta pantalla se actualiza sola.`} />
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            onClick={async () => {
              const ok = await refreshSession();
              if (ok) {
                forgetPendingMembership();
                window.location.assign("/");
              } else {
                toast.info("Todavía no te aceptaron.");
              }
            }}
          >
            Actualizar estado
          </Button>
        </div>
      ) : mode === "join" ? (
        <>
          <AuthTitle long title="Unirme con un código" subtitle={`Escribe el código que te compartió tu ${w.noun}. Un miembro aprueba tu solicitud.`} />
          <div className="space-y-4">
            {(joinNote || retryLabel) && (
              <p role="alert" aria-live="polite" className="text-base text-text">
                {joinNote ?? "Ya has enviado esta solicitud."}
                {retryLabel && <span className="block text-text-secondary">Puedes reintentar en {retryLabel}.</span>}
              </p>
            )}
            <TextField
              label="Código de acceso"
              value={joinCode}
              onChange={(e) => {
                setJoinCode(extractJoinCode(e.target.value));
                setJoinNote(null);
              }}
              autoFocus
            />
            <Button variant="primary" size="lg" className="w-full" onClick={submitJoin} disabled={submitting || !joinCode.trim() || retrySecondsLeft > 0}>
              {submitting ? "Enviando…" : retryLabel ? `Reintentar en ${retryLabel}` : joinNote ? "Reintentar" : "Enviar solicitud"}
            </Button>
          </div>
          <AuthLinks>
            <ActionLink asChild>
              <button
                type="button"
                onClick={() => {
                  setJoinNote(null);
                  setMode("menu");
                }}
              >
                Atrás
              </button>
            </ActionLink>
          </AuthLinks>
        </>
      ) : (
        <>
          <AuthTitle
            long
            title={`Aún no tienes ${w.a} ${w.noun}`}
            subtitle={
              canCreate
                ? role === "investor"
                  ? "Si te invitaron, únete con el código. Si no, puedes crear tu fondo: queda pendiente de plan hasta que el equipo lo active."
                  : "Si te invitaron, únete con el código. Si no, puedes crear tu startup y empezar con el plan Basic."
                : `Por eso todavía no ves datos. Únete con el código o el enlace que te enviaron. Si no tienes uno, escríbenos.`
            }
          />

          {hasInvitations && (
            <ul className="mb-4 space-y-3" aria-label="Invitaciones pendientes">
              {invitations.map((inv, i) => {
                const busy = decidingInvitationId === inv.invitation_id;
                return (
                  <li key={inv.invitation_id}>
                    <Card>
                      <p>
                        {inv.invited_by_name} te invitó a unirte a <span className="font-medium">{inv.target_name}</span>.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        <Button className="flex-1" variant={i === 0 ? "primary" : "secondary"} disabled={busy} onClick={() => decideInvitation(inv, "accept")}>
                          {busy ? "Procesando…" : "Aceptar invitación"}
                        </Button>
                        <Button className="flex-1" variant="ghost" disabled={busy} onClick={() => decideInvitation(inv, "decline")}>
                          Rechazar invitación
                        </Button>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}

          {/* "Unirme" va primero (ADR-0040): evita que quien fue invitado cree por error una organización duplicada. */}
          <Button size="lg" className="w-full" variant={hasInvitations ? "secondary" : "primary"} onClick={() => setMode("join")}>
            Unirme con un código
          </Button>
          {canCreate && (
            <div className="mt-3">
              <CreateOwnOrganization role={role} />
            </div>
          )}
        </>
      )}

      <AuthLinks>
        <ActionLink href={planContactMailto(`Ayuda para conectar mi cuenta`)}>Escríbenos</ActionLink>
      </AuthLinks>
    </div>
  );
}

export function NoMembershipBanner({ onOpen, role }: { onOpen: () => void; role: "user" | "investor" }) {
  const w = entityWords(role === "investor");
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          Todavía no formas parte de {w.no} {w.noun}, por eso no ves datos.
        </span>
        <ActionLink asChild>
          <button type="button" onClick={onOpen}>
            Ver cómo unirme
          </button>
        </ActionLink>
      </div>
    </Card>
  );
}