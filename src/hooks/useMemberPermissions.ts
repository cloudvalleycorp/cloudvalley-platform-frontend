import { useQuery } from "@tanstack/react-query";
import { GET_MY_ORGANIZATION_URL, parseMemberPermissions, type MemberPermissions } from "@/lib/memberPermissions";

/**
 * Permisos del equipo (D70, D72) tal como los informa el servidor. Sirve para decidir qué botones ofrecer a un miembro;
 * la autoridad sigue siendo el servidor. Sin respuesta confiable devuelve null (no se ofrece nada de más).
 */
export function useMemberPermissions(companyId: string | null, enabled = true) {
  const query = useQuery({
    queryKey: ["member-permissions", companyId],
    enabled: !!companyId && enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<MemberPermissions | null> => {
      const res = await fetch(GET_MY_ORGANIZATION_URL, { credentials: "include" });
      if (!res.ok) return null;
      return parseMemberPermissions(await res.json().catch(() => null));
    },
  });
  return { permissions: query.data ?? null, loading: query.isLoading };
}
