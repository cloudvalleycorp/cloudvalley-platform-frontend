import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { LIST_USERS_URL } from "@/lib/membership";
import { authorName } from "@/lib/recordHistory";

type Member = { user_id: string; full_name: string | null };

async function fetchMembers(): Promise<Member[]> {
  const res = await fetch(LIST_USERS_URL, { credentials: "include" });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data?.users) ? data.users : [];
}

/**
 * Resuelve el nombre de un miembro de la startup a partir de su id (la misma lista de miembros de Configuración).
 * Si no se puede resolver devuelve null: la pantalla dice "Un miembro del equipo", nunca el id.
 */
export function useMemberNames(companyId: string | null) {
  const { data } = useQuery({
    queryKey: ["company-members", companyId],
    queryFn: fetchMembers,
    enabled: !!companyId,
    staleTime: 5 * 60 * 1000,
  });
  return useCallback(
    (userId: string | null): string | null => {
      if (!userId) return null;
      // Nunca un correo como nombre: si full_name tiene aspecto de correo, se trata como sin nombre.
      return authorName(data?.find((m) => m.user_id === userId)?.full_name);
    },
    [data],
  );
}
