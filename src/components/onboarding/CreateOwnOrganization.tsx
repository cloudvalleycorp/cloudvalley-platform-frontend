import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { createOwnOrganization, isNameProblem, type CreateOwnKind } from "@/lib/ownSignup";
import { redirectToLogin } from "@/lib/navigation";
import { formatPlanDate, planContactMailto } from "@/lib/plans";
import { entityWords } from "@/lib/membership";

// "Crear mi startup" / "Crear mi fondo" (spec 6.4 y 6.5). Trato de tú (D104); sin precios ni "gratis".
// Solo se ofrece si el servidor lo permite: `onboarding.can_create` de get-session, que debe coincidir con el rol de la cuenta.
// El servidor vuelve a validar todo al crear; ocultar o mostrar el botón no es autorización.

const NAME_MAX = 120;

export function useCanCreateOwn(role: "user" | "investor"): CreateOwnKind | null {
  const { can_create } = useAuth();
  const kind: CreateOwnKind = role === "user" ? "startup" : "fund";
  return can_create === kind ? kind : null;
}

/** Texto de la confirmación previa, que avisa de lo que no se puede deshacer desde aquí. */
export function confirmationText(kind: CreateOwnKind, name: string): string {
  const n = name.trim();
  return kind === "startup"
    ? `Vas a crear la startup ${n}. Empiezas con el plan Basic de prueba. Al crearla te mostramos la fecha exacta en que termina (en UTC) y la ves siempre en Tu plan. Cuando termine puedes seguir viendo y descargando todo lo que cargaste. Una cuenta tiene una sola startup, así que no podrás crear otra con ella. ¿Confirmas?`
    : `Vas a crear el fondo ${n}. Quedará pendiente de plan hasta que el equipo de CloudValley lo active, y hasta entonces no podrás invitar ni conectar startups. Una cuenta tiene un solo fondo, así que no podrás crear otro con ella. ¿Confirmas?`;
}

export function CreateOwnOrganization({ role }: { role: "user" | "investor" }) {
  const kind = useCanCreateOwn(role);
  const { refreshSession } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<"name" | "confirm">("name");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef(false); // guarda síncrona contra el doble clic
  if (!kind) return null;

  const w = entityWords(kind === "fund");
  const label = `Crear mi ${w.noun}`;
  const trimmed = name.trim();
  const nameError = !trimmed ? `Escribe el nombre ${w.ofThe} ${w.noun}.` : trimmed.length > NAME_MAX ? `El nombre puede tener hasta ${NAME_MAX} caracteres.` : null;

  const close = (o: boolean) => {
    if (busy) return;
    setOpen(o);
    if (!o) {
      setPhase("name");
      setError(null);
    }
  };

  const create = async () => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await createOwnOrganization(kind, trimmed);
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        setError(res.message);
        // Un nombre repetido o inválido se corrige en el paso del nombre; el resto se reintenta desde la confirmación.
        if (res.status === 400 || isNameProblem(res)) setPhase("name");
        return;
      }
      // La organización nueva todavía no está en la cookie: sin refrescar, la sesión sigue "sin organización".
      const refreshed = await refreshSession();
      if (!refreshed) {
        setError(`Creamos ${w.a} ${w.noun}, pero no pudimos actualizar tu sesión. Recarga la página para seguir.`);
        return;
      }
      setOpen(false);
      // La fecha sale de lo que devolvió el servidor, nunca de un valor fijo del cliente.
      const until = formatPlanDate(res.planValidUntil);
      toast.success(
        kind === "startup" && until
          ? `Creamos tu startup. Empiezas con el plan Basic hasta el ${until} (UTC).`
          : `Creamos tu ${w.noun}.`,
      );
      navigate("/onboarding", { replace: true });
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <FormDialog
        open={open}
        onOpenChange={close}
        title={phase === "name" ? label : "Confirma antes de crear"}
        description={phase === "name" ? `Solo te pedimos el nombre ${w.ofThe} ${w.noun}. El resto lo completas después.` : confirmationText(kind, trimmed)}
        busy={busy}
        footer={
          <>
            <Button
              variant="ghost"
              className="min-h-11"
              disabled={busy}
              onClick={() => (phase === "name" ? close(false) : (setPhase("name"), setError(null)))}
            >
              {phase === "name" ? "Cancelar" : "Volver"}
            </Button>
            <Button
              className="min-h-11"
              disabled={busy || (phase === "name" && !!nameError)}
              onClick={() => (phase === "name" ? (setError(null), setPhase("confirm")) : void create())}
            >
              {phase === "name" ? "Revisar y confirmar" : busy ? "Creando…" : `Crear ${w.noun}`}
            </Button>
          </>
        }
      >
        {phase === "name" && (
          <FormField label={`Nombre ${w.ofThe} ${w.noun}`} htmlFor="create-own-name" error={name && nameError ? nameError : undefined}>
            <Input
              id="create-own-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-11"
              autoFocus
              autoComplete="organization"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !nameError) {
                  e.preventDefault();
                  setError(null);
                  setPhase("confirm");
                }
              }}
            />
          </FormField>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive-dark">
            {error}
          </p>
        )}
      </FormDialog>
    </>
  );
}

/** Lo que se muestra cuando el servidor no deja crear: registro cerrado y cómo contactar. Nunca un botón muerto. */
export function RegistrationClosedNote({ role }: { role: "user" | "investor" }) {
  const kind = useCanCreateOwn(role);
  if (kind) return null;
  const w = entityWords(role === "investor");
  return (
    <p className="text-sm text-muted-foreground" data-testid="registration-closed">
      Registro cerrado por ahora. Para crear {w.a} {w.noun} escribe a{" "}
      <a href={planContactMailto(`Alta de ${w.noun} en CloudValley`)} className="text-foreground underline underline-offset-2 hover:no-underline">
        team@cloudvalley.vc
      </a>
      .
    </p>
  );
}
