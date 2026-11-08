import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE_URL } from "@/lib/apiConfig";

const GET_MY_ORGANIZATION_URL = `${API_BASE_URL}/get-my-organization`;

/**
 * D69/D72: quién puede enviar reportes al fondo. El dueño siempre; un miembro solo si el dueño encendió
 * `member_permissions.publish` (get-my-organization; ausente = false). Es solo para mostrar u ocultar:
 * la autoridad es el servidor, que devuelve 403 a quien no tiene el permiso.
 */
export function useCanPublish(): { canPublish: boolean; resolved: boolean } {
  const { is_owner, role, loading } = useAuth();
  const [memberPublish, setMemberPublish] = useState(false);
  const [resolved, setResolved] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (is_owner || role !== "user") {
      setResolved(true);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(GET_MY_ORGANIZATION_URL, { credentials: "include" });
        const data = res.ok ? await res.json() : null;
        if (!cancelled) setMemberPublish(data?.member_permissions?.publish === true);
      } catch {
        // Sin respuesta no se asume permiso: queda en falso.
      } finally {
        if (!cancelled) setResolved(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [is_owner, role, loading]);

  return { canPublish: !!is_owner || memberPublish, resolved };
}
