import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  confirmProposal,
  discardProposal,
  fetchConnections,
  fetchCountPending,
  fetchListEntries,
  fetchListPending,
  retryMemoryRead,
  revertConnection,
  revokeConnection,
  setConfirmOption,
  setOwnersOnly,
  writeEntry,
  type WriteBody,
} from "@/lib/memory";

// Hooks de TanStack Query de la memoria. Sin polling: los GET consumen el tope de lecturas por persona y hora (600).
// Se piden al abrir y tras confirmar, descartar, deshacer o cambiar una opción (invalidación). Nada se da por hecho antes del servidor.

export const memoryKeys = {
  all: ["memoria"] as const,
  count: ["memoria", "count"] as const,
  pending: ["memoria", "pending"] as const,
  entries: ["memoria", "entries"] as const,
  connections: ["memoria", "connections"] as const,
};

const BADGE_MIN_INTERVAL_MS = 60_000;

const readOptions = { retry: retryMemoryRead, refetchOnWindowFocus: false } as const;

/** `refreshOnFocus`: para la insignia del menú. Vuelve a leer al recuperar el foco, con 60 s como mínimo entre pedidos. */
export function useMemoryCount(enabled = true, options?: { refreshOnFocus?: boolean }) {
  const focus = options?.refreshOnFocus ? { refetchOnWindowFocus: true, staleTime: BADGE_MIN_INTERVAL_MS } : {};
  return useQuery({ queryKey: memoryKeys.count, queryFn: ({ signal }) => fetchCountPending(signal), enabled, ...readOptions, ...focus });
}

/** Solo para quien puede confirmar (`puede_confirmar`): para el resto el servidor responde 403 confirm_not_allowed. */
export function useMemoryPending(enabled: boolean) {
  return useQuery({ queryKey: memoryKeys.pending, queryFn: ({ signal }) => fetchListPending(signal), enabled, ...readOptions });
}

export function useMemoryEntries(enabled = true) {
  return useQuery({ queryKey: memoryKeys.entries, queryFn: ({ signal }) => fetchListEntries(signal), enabled, ...readOptions });
}

export function useMcpConnections(enabled = true) {
  // Solo este hook relee al volver a la pestaña: tras pagar o conectar en otra ventana, el plan y la lista deben ponerse al día.
  return useQuery({ queryKey: memoryKeys.connections, queryFn: ({ signal }) => fetchConnections(signal), enabled, ...readOptions, refetchOnWindowFocus: "always" });
}

/** Tras cualquier escritura se vuelve a leer el estado real, incluso si falló (un 403 o un 409 cambian lo que se ve). */
function useInvalidateMemory() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: memoryKeys.all });
}

export function useConfirmProposal() {
  const invalidate = useInvalidateMemory();
  return useMutation({
    mutationFn: (p: { proposal_id: string; hash: string }) => confirmProposal(p.proposal_id, p.hash),
    onSettled: invalidate,
  });
}

export function useDiscardProposal() {
  const invalidate = useInvalidateMemory();
  return useMutation({ mutationFn: (proposal_id: string) => discardProposal(proposal_id), onSettled: invalidate });
}

export function useSetConfirmOption() {
  const invalidate = useInvalidateMemory();
  return useMutation({ mutationFn: (value: boolean) => setConfirmOption(value), onSettled: invalidate });
}

/** Crear, editar, archivar o restaurar a mano. Se invalidan listas y conteo tras cada escritura, también si falló. La pantalla evita el doble envío con `isPending`. */
export function useWriteEntry() {
  const invalidate = useInvalidateMemory();
  return useMutation({ mutationFn: (body: WriteBody) => writeEntry(body), onSettled: invalidate });
}

export function useRevertConnection() {
  const invalidate = useInvalidateMemory();
  return useMutation({ mutationFn: (ai_session: string) => revertConnection(ai_session), onSettled: invalidate });
}

export function useRevokeConnection() {
  const invalidate = useInvalidateMemory();
  return useMutation({ mutationFn: (connection_id: string) => revokeConnection(connection_id), onSettled: invalidate });
}

export function useSetOwnersOnly() {
  const invalidate = useInvalidateMemory();
  return useMutation({ mutationFn: (value: boolean) => setOwnersOnly(value), onSettled: invalidate });
}
