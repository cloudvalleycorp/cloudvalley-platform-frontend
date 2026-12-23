import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  confirmProposal,
  discardProposal,
  fetchConnections,
  fetchCountPending,
  fetchListEntries,
  fetchListPending,
  retryMemoriaRead,
  revertConnection,
  revokeConnection,
  setConfirmOption,
  setOwnersOnly,
  writeEntry,
  type WriteBody,
} from "@/lib/memoria";

// Hooks de TanStack Query de la memoria. Sin polling: los GET consumen el tope de lecturas por persona y hora (600).
// Se piden al abrir y tras confirmar, descartar, deshacer o cambiar una opción (invalidación). Nada se da por hecho antes del servidor.

export const memoriaKeys = {
  all: ["memoria"] as const,
  count: ["memoria", "count"] as const,
  pending: ["memoria", "pending"] as const,
  entries: ["memoria", "entries"] as const,
  connections: ["memoria", "connections"] as const,
};

const BADGE_MIN_INTERVAL_MS = 60_000;

const readOptions = { retry: retryMemoriaRead, refetchOnWindowFocus: false } as const;

/** `refreshOnFocus`: para la insignia del menú. Vuelve a leer al recuperar el foco, con 60 s como mínimo entre pedidos. */
export function useMemoryCount(enabled = true, options?: { refreshOnFocus?: boolean }) {
  const focus = options?.refreshOnFocus ? { refetchOnWindowFocus: true, staleTime: BADGE_MIN_INTERVAL_MS } : {};
  return useQuery({ queryKey: memoriaKeys.count, queryFn: ({ signal }) => fetchCountPending(signal), enabled, ...readOptions, ...focus });
}

/** Solo para quien puede confirmar (`puede_confirmar`): para el resto el servidor responde 403 confirm_not_allowed. */
export function useMemoryPending(enabled: boolean) {
  return useQuery({ queryKey: memoriaKeys.pending, queryFn: ({ signal }) => fetchListPending(signal), enabled, ...readOptions });
}

export function useMemoryEntries(enabled = true) {
  return useQuery({ queryKey: memoriaKeys.entries, queryFn: ({ signal }) => fetchListEntries(signal), enabled, ...readOptions });
}

export function useMcpConnections(enabled = true) {
  return useQuery({ queryKey: memoriaKeys.connections, queryFn: ({ signal }) => fetchConnections(signal), enabled, ...readOptions });
}

/** Tras cualquier escritura se vuelve a leer el estado real, incluso si falló (un 403 o un 409 cambian lo que se ve). */
function useInvalidateMemoria() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: memoriaKeys.all });
}

export function useConfirmProposal() {
  const invalidate = useInvalidateMemoria();
  return useMutation({
    mutationFn: (p: { proposal_id: string; hash: string }) => confirmProposal(p.proposal_id, p.hash),
    onSettled: invalidate,
  });
}

export function useDiscardProposal() {
  const invalidate = useInvalidateMemoria();
  return useMutation({ mutationFn: (proposal_id: string) => discardProposal(proposal_id), onSettled: invalidate });
}

export function useSetConfirmOption() {
  const invalidate = useInvalidateMemoria();
  return useMutation({ mutationFn: (valor: boolean) => setConfirmOption(valor), onSettled: invalidate });
}

/** Crear, editar, archivar o restaurar a mano. Se invalidan listas y conteo tras cada escritura, también si falló. La pantalla evita el doble envío con `isPending`. */
export function useWriteEntry() {
  const invalidate = useInvalidateMemoria();
  return useMutation({ mutationFn: (body: WriteBody) => writeEntry(body), onSettled: invalidate });
}

export function useRevertConnection() {
  const invalidate = useInvalidateMemoria();
  return useMutation({ mutationFn: (sesion_ia: string) => revertConnection(sesion_ia), onSettled: invalidate });
}

export function useRevokeConnection() {
  const invalidate = useInvalidateMemoria();
  return useMutation({ mutationFn: (connection_id: string) => revokeConnection(connection_id), onSettled: invalidate });
}

export function useSetOwnersOnly() {
  const invalidate = useInvalidateMemoria();
  return useMutation({ mutationFn: (valor: boolean) => setOwnersOnly(valor), onSettled: invalidate });
}
