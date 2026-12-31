import type { ReactNode } from "react";
import { redirectToLogin } from "@/lib/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { User as UserIcon, Mail } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { ImageUploadField } from "@/components/ImageUploadField";
import { SectionCard } from "@/components/SectionCard";
import { useAuth } from "@/contexts/AuthContext";
import { useImageUpload } from "@/hooks/useImageUpload";
import { API_BASE_URL } from "@/lib/apiConfig";

const MANAGE_USERS_URL = `${API_BASE_URL}/manage-users`;
const REQUEST_EMAIL_CHANGE_URL = `${API_BASE_URL}/request-email-change`;

// Matches the backend's own validation (auth/request-email-change) so the error
// shows up while typing instead of only after a round-trip to the server.
const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Perfil personal (avatar, nombre, rol, LinkedIn, email) — sección "Perfil"
// del shell único de Configuración (mockup aprobado: Perfil/Startup/
// Miembros/Integraciones/Privacidad, sin pantalla "Mi cuenta" aparte).
// Antes vivía sola en /account; esa ruta ahora redirige acá.
export function ProfileSection({ headerAction }: { headerAction?: ReactNode } = {}) {
  const { user, email, user_id, role, full_name, avatar_url, role_title, linkedin_url, refreshSession } = useAuth();

  const [fullName, setFullName] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const { upload: uploadAvatar, uploading: uploadingAvatar } = useImageUpload({ kind: "avatar", userId: user_id ?? undefined });

  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  useEffect(() => {
    if (full_name) setFullName(full_name);
  }, [full_name]);
  useEffect(() => {
    setRoleTitle(role_title ?? "");
  }, [role_title]);
  useEffect(() => {
    setLinkedinUrl(linkedin_url ?? "");
  }, [linkedin_url]);

  if (!user) return null;

  const saveProfile = async () => {
    const next = fullName.trim();
    if (!next) return;
    if (!user_id) {
      toast.error("Todavía no se cargó tu cuenta. Espera un segundo y vuelve a intentar.");
      return;
    }
    setSavingProfile(true);
    try {
      const body: Record<string, unknown> = {
        user_id,
        full_name: next,
        role_title: roleTitle.trim() || null,
        linkedin_url: linkedinUrl.trim() || null,
      };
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
        // Mensaje fijo: el texto crudo del servidor no es copy de producto.
        toast.error(
          res.status === 403
            ? "No tienes permiso para editar este perfil."
            : res.status === 429
              ? "Hiciste muchos intentos. Espera unos minutos y vuelve a intentar."
              : res.status === 400
                ? "Revisa los datos del perfil: no pudimos guardarlos."
                : "No pudimos actualizar el perfil. Prueba de nuevo en unos segundos.",
        );
        return;
      }
      toast.success("Perfil actualizado");
      await refreshSession();
    } catch {
      toast.error("No hay conexión. Revisa tu red y vuelve a intentar.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarSelect = async (file: File) => {
    const ok = await uploadAvatar(file);
    if (ok) await refreshSession();
  };

  const submitEmailChange = async () => {
    const next = newEmail.trim();
    if (!next) return;
    if (!EMAIL_REGEX.test(next)) {
      setEmailError("Ingresa un correo válido");
      return;
    }
    setEmailError(null);
    setSendingEmail(true);
    try {
      const res = await fetch(REQUEST_EMAIL_CHANGE_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ new_email: next }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (res.status === 403) {
        // 403 con code `recent_login_required`: la cuenta tiene permiso, pero hace falta un ingreso reciente (verificado en request-email-change).
        const data = await res.json().catch(() => null);
        setEmailError(
          data?.code === "recent_login_required"
            ? "Por seguridad, vuelve a ingresar con el enlace de tu correo y repite el cambio."
            : "No tienes permiso para cambiar el correo de esta cuenta.",
        );
        return;
      }
      if (res.status === 429) {
        setEmailError("Hiciste muchos intentos. Espera unos minutos y vuelve a intentar.");
        return;
      }
      if (res.status === 409) {
        setEmailError("Ese correo ya está en uso. Prueba con otro.");
        return;
      }
      if (res.status === 400) {
        setEmailError("Revisa el correo: no pudimos usarlo.");
        return;
      }
      if (!res.ok) {
        setEmailError("No pudimos enviar el enlace. Prueba de nuevo en unos segundos.");
        return;
      }
      setEmailModalOpen(false);
      setNewEmail("");
      toast.success(
        "Te enviamos un enlace de confirmación a tu nuevo correo. Haz clic ahí para completar el cambio.",
        { duration: 8000 }
      );
    } catch {
      setEmailError("No hay conexión. Revisa tu red y vuelve a intentar.");
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <>
      <SectionCard
        action={headerAction}
        title={
          <span className="flex items-center gap-2">
            <UserIcon size={14} strokeWidth={1.5} className="text-text-secondary" />
            Perfil
          </span>
        }
      >
        <div className="space-y-5">
          <ImageUploadField
            imageUrl={avatar_url}
            fallback={(fullName || email || "?").trim().slice(0, 2).toUpperCase()}
            shape="circle"
            size={64}
            uploading={uploadingAvatar}
            onSelect={handleAvatarSelect}
            hint={`Se ve en el header${role === "investor" ? " y en la lista de miembros de tu fondo" : " y en la lista de miembros de tu startup"}. PNG, JPG o WEBP, hasta 5MB.`}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Nombre completo" htmlFor="profile-full-name">
              <Input
                id="profile-full-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Tu nombre"
              />
            </FormField>
            <FormField label="Rol" htmlFor="profile-role-title">
              <Input
                id="profile-role-title"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder={role === "investor" ? "Ej: Partner, Analista" : role === "admin" ? "Ej: Operaciones" : "Ej: CEO, CFO, Head of Growth"}
              />
            </FormField>
          </div>

          <FormField label="LinkedIn" htmlFor="profile-linkedin">
            <Input
              id="profile-linkedin"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="linkedin.com/in/tu-usuario"
            />
          </FormField>

          <Button size="sm" onClick={saveProfile} disabled={savingProfile || !fullName.trim() || !user_id}>
            {savingProfile ? "Guardando…" : "Guardar cambios"}
          </Button>

          <div className="space-y-2 pt-1 border-t border-border">
            <Label className="pt-4 block">Correo</Label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-field-lg control-h px-3 flex items-center rounded-btn border border-border bg-surface-sidebar text-base text-text">
                {email ?? "Sin dato"}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setNewEmail("");
                  setEmailError(null);
                  setEmailModalOpen(true);
                }}
              >
                <Mail size={12} className="mr-2" />
                Cambiar correo
              </Button>
            </div>
          </div>
        </div>
      </SectionCard>

      <FormDialog
        size="narrow"
        open={emailModalOpen}
        onOpenChange={setEmailModalOpen}
        title="Cambiar correo"
        description="Te vamos a enviar un enlace de confirmación al nuevo correo. Tu correo actual se mantiene hasta que confirmes desde ahí."
        onSubmit={submitEmailChange}
        submitLabel={sendingEmail ? "Enviando…" : "Enviar enlace"}
        busy={sendingEmail}
        error={emailError}
        submitDisabled={!EMAIL_REGEX.test(newEmail.trim())}
      >
        <FormField label="Nuevo correo" htmlFor="new-email" helpText="Escribe el correo completo, por ejemplo nombre@empresa.com">
        <Input
          id="new-email"
          type="email"
          value={newEmail}
          onChange={(e) => {
            setNewEmail(e.target.value);
            setEmailError(null);
          }}
          placeholder="nuevo@email.com"
          autoFocus
        />
        </FormField>
      </FormDialog>
    </>
  );
}
