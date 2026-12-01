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
        let msg = "No se pudo guardar tu nombre";
        try {
          const data = await res.json();
          if (data?.error) msg = data.error;
        } catch {
          // ignore
        }
        toast.error(msg);
        return;
      }
      await refreshSession();
    } catch {
      toast.error("No se pudo guardar tu nombre. Revisa tu conexión.");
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
