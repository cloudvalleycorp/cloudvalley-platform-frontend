import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import { Button, TextField } from "@/components/ds";
import { SectionCard } from "@/components/SectionCard";
import { useAuth } from "@/contexts/AuthContext";
import { dismissMemberWelcome, isMemberWelcomeDismissed } from "@/lib/onboardingState";
import { redirectToLogin } from "@/lib/navigation";
import { saveOwnName } from "@/lib/ownName";

// Tarjeta de bienvenida del miembro de una startup o de un fondo (spec 6.12). No bloquea nada y se muestra mientras falte el nombre.
// Trato de tú (D104). Solo nombra las secciones reales de cada rol (src/App.tsx) y lo que la spec marca como acciones del dueño.
// No inventa permisos: lo que cada persona puede hacer lo decide el servidor, y la tarjeta lo dice.

type Item = { to: string; label: string };

const STARTUP_SEES: Item[] = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/roadmap", label: "Tareas" },
  { to: "/metrics", label: "Métricas" },
  { to: "/reporting", label: "Reporting" },
  { to: "/data-room", label: "Data Room" },
  { to: "/plan", label: "Tu plan" },
];
const FUND_SEES: Item[] = [
  { to: "/overview", label: "Overview" },
  { to: "/portfolio", label: "Portfolio" },
  { to: "/tasks", label: "Tareas" },
  { to: "/requisitos", label: "Requisitos" },
  { to: "/plan", label: "Tu plan" },
];

const OWNER_ONLY: Record<"startup" | "fund", string> = {
  startup: "Gestionar miembros, regenerar el código, cambiar el perfil de la startup y solicitar conexiones son acciones del dueño.",
  fund: "Invitar startups, asignar cobertura Premium y solicitar conexiones son acciones del dueño.",
};

export function MemberWelcomeCard({ kind }: { kind: "startup" | "fund" }) {
  const { is_owner, full_name, user_id, refreshSession } = useAuth();
  const [dismissed, setDismissed] = useState(() => (user_id ? isMemberWelcomeDismissed(user_id) : false));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Solo miembros que todavía no cargaron su nombre. El dueño tiene su propio onboarding.
  if (is_owner || !user_id || full_name?.trim() || dismissed) return null;

  const sees = kind === "startup" ? STARTUP_SEES : FUND_SEES;

  const close = () => {
    dismissMemberWelcome(user_id);
    setDismissed(true);
  };

  const save = async () => {
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await saveOwnName(user_id, n);
      if (res.status === 401) return redirectToLogin();
      if (!res.ok) {
        setError(res.status === null ? "No pudimos conectar con CloudValley. Revisa tu conexión y prueba de nuevo." : "No pudimos guardar tu nombre. Prueba de nuevo.");
        return;
      }
      // Con el nombre en la sesión la tarjeta se va sola; si el refresco falla, se cierra igual: el nombre ya quedó guardado.
      if (!(await refreshSession())) close();
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard
      padding="sm"
      title={kind === "startup" ? "Bienvenido al equipo de tu startup" : "Bienvenido al equipo de tu fondo"}
      description="Esto no bloquea nada: puedes seguir usando CloudValley ahora."
    >
      <div className="space-y-4">
        <div>
          <p className="text-base font-semibold text-text mb-1">Lo que ves</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-base">
            {sees.map((i) => (
              <li key={i.to}>
                <Link to={i.to} className="text-text underline underline-offset-2 hover:no-underline">
                  {i.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-base text-text-secondary">
          {OWNER_ONLY[kind]} El servidor valida cada acción según tus permisos.
        </p>
        <div className="sm:w-1/2">
          <TextField id="member-name" label="Tu nombre" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </div>
        {error && (
          <p role="alert" className="flex items-start gap-2 text-base text-danger">
            <AlertCircle size={16} strokeWidth={1.5} className="mt-1 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={save} disabled={busy || !name.trim()}>
            {busy ? "Guardando…" : "Guardar nombre"}
          </Button>
          <Button variant="ghost" onClick={close} disabled={busy}>
            Descartar
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
