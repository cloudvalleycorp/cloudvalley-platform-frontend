import { useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/LoadingState";
import { redirectToLogin } from "@/lib/navigation";
import {
  GET_MY_ORGANIZATION_URL,
  parseMemberPermissions,
  updateMemberPermissions,
  type MemberPermissionKey,
  type MemberPermissions,
} from "@/lib/memberPermissions";

const OPTIONS: { key: MemberPermissionKey; label: string; help: string }[] = [
  {
    key: "edit_values",
    label: "Los miembros pueden corregir valores cargados de la startup",
    help: "Corrigen los valores propios y los de otras personas. Eliminar sigue siendo tuyo.",
  },
  {
    key: "publish",
    label: "Los miembros pueden publicar y enviar reportes al fondo",
    help: "Si lo apagas, solo tú puedes publicar, compartir y dejar de compartir reportes.",
  },
];

/**
 * Panel de permisos del equipo (D70, D72). Solo dueño y admin lo ven: lo decide quien lo monta, y el servidor
 * lo rechaza igual con 403 si no corresponde. Lo que se muestra es lo que el servidor confirma.
 */
export function TeamPermissionsPanel({ companyId }: { companyId: string }) {
  const [perms, setPerms] = useState<MemberPermissions | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState<Record<MemberPermissionKey, boolean>>({ edit_values: false, publish: false });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch(GET_MY_ORGANIZATION_URL, { credentials: "include" });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      const parsed = res.ok ? parseMemberPermissions(await res.json().catch(() => null)) : null;
      if (parsed) setPerms(parsed);
      else setLoadFailed(true);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, companyId]);

  const change = async (key: MemberPermissionKey, next: boolean) => {
    if (!perms || saving[key]) return;
    const previous = perms[key];
    setPerms((p) => (p ? { ...p, [key]: next } : p)); // optimista
    setSaving((s) => ({ ...s, [key]: true }));
    const result = await updateMemberPermissions(companyId, { [key]: next });
    if ("permissions" in result) {
      // Se toma del servidor solo la clave que cambió: otro cambio en vuelo no se pisa.
      setPerms((p) => (p ? { ...p, [key]: result.permissions[key] } : p));
      toast.success("Cambio guardado.");
    } else {
      setPerms((p) => (p ? { ...p, [key]: previous } : p)); // rollback
      if (result.unauthorized) redirectToLogin();
      else toast.error(result.message);
    }
    setSaving((s) => ({ ...s, [key]: false }));
  };

  return (
    <section aria-labelledby="team-permissions-title" className="border border-border rounded-btn bg-surface-card overflow-hidden">
      <div className="px-6 pt-6 pb-4 border-b border-border">
        <div className="flex items-center gap-2">
          <ShieldCheck size={14} strokeWidth={1.5} className="text-text-secondary" aria-hidden="true" />
          <h2 id="team-permissions-title" className="text-base font-medium text-text">Qué pueden hacer los miembros</h2>
        </div>
        <p className="text-xs text-text-secondary mt-1 ml-6">Cada startup define cómo trabaja su equipo. Por defecto los miembros arman borradores y suben documentos.</p>
      </div>
      <div className="px-6 py-5">
        {loading ? (
          <LoadingState />
        ) : loadFailed || !perms ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-base text-danger">
            <span>No pudimos cargar los permisos del equipo.</span>
            <Button type="button" size="sm" variant="outline" className="min-h-control-touch" onClick={() => void load()}>Reintentar</Button>
          </div>
        ) : (
          <ul className="space-y-1">
            {OPTIONS.map((o) => (
              <li key={o.key} className="flex items-start justify-between gap-4 py-3 border-b border-border last:border-0 min-h-control-touch">
                <div className="min-w-0">
                  <p id={`perm-${o.key}-label`} className="text-base font-medium">{o.label}</p>
                  <p id={`perm-${o.key}-help`} className="text-xs text-text-secondary mt-1">{o.help}</p>
                </div>
                <Switch
                  checked={perms[o.key]}
                  disabled={saving[o.key]}
                  onCheckedChange={(v) => void change(o.key, v)}
                  aria-labelledby={`perm-${o.key}-label`}
                  aria-describedby={`perm-${o.key}-help`}
                  className="mt-1"
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
