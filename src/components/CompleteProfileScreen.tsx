import { redirectToLogin } from "@/lib/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ActionLink, Button, TextField } from "@/components/ds";
import { AuthShell, AuthTitle, AuthLinks } from "@/components/brand/AuthShell";
import { BrandHeader } from "@/components/brand/BrandHeader";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE_URL } from "@/lib/apiConfig";
import { BrandName } from "@/components/brand/BrandName";

const MANAGE_USERS_URL = `${API_BASE_URL}/manage-users`;

// A minimal, single-step version of Onboarding's "quién sos" step — for people who
// already belong to an org (joined via invite, where accept-invite intentionally
// doesn't collect a name) rather than the ones going through the full company-
// creation wizard. Same visual language, none of the company-profile steps.
export function CompleteProfileScreen({ onSkip }: { onSkip: () => void }) {
  const { user_id, email, refreshSession } = useAuth();
  const [fullName, setFullName] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const next = fullName.trim();
    if (!next) return;
    // manage-users only accepts user_id, no email fallback — this screen only
    // renders once AppLayout has already resolved a session, so user_id should
    // be present by the time someone can reach "Continuar"; the check is a
    // safeguard against a race, not the expected path.
    if (!user_id) {
      toast.error("Todavía no se cargó tu cuenta. Espera un segundo y vuelve a intentar.");
      return;
    }
    setSaving(true);
    try {
      const body: Record<string, unknown> = { user_id, full_name: next };
      const res = await fetch(MANAGE_USERS_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        // Mensaje fijo por causa: el texto crudo del servidor no es copy de producto.
        toast.error(
          res.status === 403
            ? "No tienes permiso para guardar este nombre."
            : res.status === 429
              ? "Hiciste muchos intentos. Espera unos minutos y vuelve a intentar."
              : res.status === 400
                ? "Revisa tu nombre: no pudimos guardarlo."
                : "No pudimos guardar tu nombre. Prueba de nuevo en unos segundos.",
        );
        return;
      }
      // El nombre ya quedó guardado: si la sesión no se pudo refrescar, se dice y se ofrece recargar en vez de dejar la pantalla igual.
      const refreshed = await refreshSession();
      if (!refreshed) {
        toast.success("Guardamos tu nombre. Recarga la página para continuar.", {
          duration: Infinity,
          action: { label: "Recargar", onClick: () => window.location.reload() },
        });
      }
    } catch {
      toast.error("No hay conexión. Revisa tu red y vuelve a intentar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell>
      <BrandHeader />
      <AuthTitle long title={<>Te damos la bienvenida a <BrandName />.</>} subtitle="Cuéntanos tu nombre para terminar de configurar tu cuenta." />
      <div className="space-y-4">
        <TextField
          label="Tu nombre completo"
          hint={<>Correo de la cuenta: <span className="text-text">{email ?? "Sin dato"}</span></>}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          autoFocus
        />
        <Button variant="primary" size="lg" className="w-full" onClick={save} disabled={!fullName.trim() || saving || !user_id}>
          {saving ? "Guardando…" : "Guardar nombre"}
        </Button>
      </div>
      <AuthLinks>
        <ActionLink asChild>
          <button type="button" onClick={onSkip}>
            Ahora no
          </button>
        </ActionLink>
      </AuthLinks>
    </AuthShell>
  );
}
