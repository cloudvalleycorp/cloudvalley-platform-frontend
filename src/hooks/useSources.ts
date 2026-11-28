import { safeGoogleAuthUrl } from "@/lib/safeUrl";
import { useCallback, useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { handleMembershipError } from "@/lib/membership";
import { LIST_FINANCIAL_IMPORT_LOG_URL } from "@/lib/financialData";
import {
  CONNECT_SHEETS_URL,
  DISCONNECT_SHEETS_URL,
  LIST_GOOGLE_ACCOUNTS_URL,
  LIST_SHEET_CONNECTIONS_URL,
  REMOVE_SHEET_CONNECTION_URL,
  SYNC_SHEETS_URL,
  parseSheetsError,
  type GoogleAccount,
  type GoogleAccountsResponse,
  type SheetConnection,
  type SyncResult,
} from "@/lib/sheetsIntegration";
import { WorkbookApiError } from "@/lib/workbookAnalysis";
import {
  listSyncTargets,
  listWorkbookImports,
  resyncWorkbook,
  setSyncTargetSettings,
  type ResyncResponse,
  type SetSyncTargetSettingsRequest,
  type SyncTarget,
} from "@/lib/workbookSync";
import type { ManualLog } from "@/lib/sources";

export type ResyncOutcome =
  | { kind: "result"; result: ResyncResponse; at: number }
  | { kind: "error"; code: string; message: string; at: number };

// Todo lo que muestra la pantalla Fuentes. Lo que es del dueño (conexiones, destinos, cuentas) no se pide a un miembro:
// el backend responde 403 y no hay nada que mostrarle.
export function useSources(companyId: string | null, isOwner: boolean) {
  const qc = useQueryClient();
  const enabled = !!companyId;
  const q = (suffix: string) => ["sources", companyId, suffix] as const;
  const qs = `?company_id=${encodeURIComponent(companyId ?? "")}`;

  const accountsQ = useQuery({
    queryKey: q("accounts"),
    enabled: enabled && isOwner,
    queryFn: async (): Promise<GoogleAccountsResponse> => {
      const res = await fetch(`${LIST_GOOGLE_ACCOUNTS_URL}${qs}`, { credentials: "include" });
      if (!res.ok) throw new Error("accounts");
      const data = (await res.json()) as GoogleAccountsResponse;
      return { source_enabled: data?.source_enabled !== false, accounts: Array.isArray(data?.accounts) ? data.accounts : [] };
    },
  });

  const connectionsQ = useQuery({
    queryKey: q("connections"),
    enabled: enabled && isOwner,
    queryFn: async (): Promise<SheetConnection[]> => {
      const res = await fetch(`${LIST_SHEET_CONNECTIONS_URL}${qs}`, { credentials: "include" });
      if (!res.ok) throw new Error("connections");
      const data = await res.json();
      return Array.isArray(data?.connections) ? data.connections : [];
    },
  });

  const targetsQ = useQuery({
    queryKey: q("targets"),
    enabled: enabled && isOwner,
    queryFn: async (): Promise<SyncTarget[]> => (await listSyncTargets(companyId!)).targets,
  });

  const importsQ = useInfiniteQuery({
    queryKey: q("imports"),
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => listWorkbookImports(companyId!, pageParam),
    getNextPageParam: (last) => (last.truncated && last.next_before ? last.next_before : undefined),
  });

  const logsQ = useQuery({
    queryKey: ["financial-import-log", companyId],
    enabled,
    queryFn: async (): Promise<ManualLog[]> => {
      const res = await fetch(`${LIST_FINANCIAL_IMPORT_LOG_URL}${qs}`, { credentials: "include" });
      if (!res.ok) throw new Error("import-log");
      const data = await res.json();
      return Array.isArray(data?.logs) ? data.logs : [];
    },
  });

  const imports = useMemo(() => importsQ.data?.pages.flatMap((p) => p.imports) ?? [], [importsQ.data]);
  const degradedWarning = importsQ.data?.pages.find((p) => p.degraded)?.warning ?? null;

  const refresh = useCallback(async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["sources", companyId] }),
      qc.invalidateQueries({ queryKey: ["financial-import-log", companyId] }),
      qc.invalidateQueries({ queryKey: ["financial-metrics", companyId] }),
    ]);
  }, [qc, companyId]);

  // ---- Actualizar ahora (una planilla de Google)
  const [outcomes, setOutcomes] = useState<Record<string, ResyncOutcome>>({});
  const [busyTargets, setBusyTargets] = useState<Record<string, boolean>>({});
  const setBusy = (id: string, v: boolean) => setBusyTargets((p) => ({ ...p, [id]: v }));

  const resync = useCallback(
    async (target: SyncTarget): Promise<ResyncOutcome | null> => {
      if (!companyId) return null;
      setBusy(target.target_id, true);
      try {
        const result = await resyncWorkbook({ company_id: companyId, target_id: target.target_id });
        const outcome: ResyncOutcome = { kind: "result", result, at: Date.now() };
        setOutcomes((p) => ({ ...p, [target.target_id]: outcome }));
        await refresh();
        return outcome;
      } catch (err) {
        const e = err instanceof WorkbookApiError ? err : null;
        const outcome: ResyncOutcome = {
          kind: "error",
          code: e?.code ?? "unknown",
          message: e?.message ?? "No pudimos actualizar la planilla. Prueba de nuevo en un minuto.",
          at: Date.now(),
        };
        setOutcomes((p) => ({ ...p, [target.target_id]: outcome }));
        // Un 409 de "ya se está actualizando" se resuelve solo: se vuelve a consultar el estado.
        if (e?.code === "lease_active") await refresh();
        return outcome;
      } finally {
        setBusy(target.target_id, false);
      }
    },
    [companyId, refresh]
  );

  const clearOutcome = (targetId: string) => setOutcomes((p) => {
    const next = { ...p };
    delete next[targetId];
    return next;
  });

  // ---- Programar, pausar y reanudar
  const saveSettings = useCallback(
    async (req: Omit<SetSyncTargetSettingsRequest, "company_id">): Promise<{ ok: boolean; code?: string; message?: string }> => {
      if (!companyId) return { ok: false, code: "no_company", message: "No encontramos tu startup." };
      setBusy(req.target_id, true);
      try {
        await setSyncTargetSettings({ ...req, company_id: companyId });
        await refresh();
        return { ok: true };
      } catch (err) {
        const e = err instanceof WorkbookApiError ? err : null;
        return { ok: false, code: e?.code ?? "unknown", message: e?.message ?? "No pudimos guardar la actualización. Prueba de nuevo." };
      } finally {
        setBusy(req.target_id, false);
      }
    },
    [companyId, refresh]
  );

  // ---- Conexiones anteriores
  const [legacyBusy, setLegacyBusy] = useState<Record<string, boolean>>({});
  const syncLegacy = useCallback(
    async (connectionId: string): Promise<SyncResult | null> => {
      if (!companyId) return null;
      setLegacyBusy((p) => ({ ...p, [connectionId]: true }));
      try {
        const res = await fetch(SYNC_SHEETS_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ company_id: companyId, connection_id: connectionId }),
        });
        if (!res.ok) {
          const err = await parseSheetsError(res);
          toast.error(err.message ?? "No pudimos actualizar la hoja. Prueba de nuevo en un minuto.");
          return null;
        }
        if (await handleMembershipError(res)) return null;
        const data = (await res.json()) as SyncResult;
        if (data.status === "error") toast.error("No pudimos actualizar la hoja. Revisa que sigas teniendo acceso y prueba de nuevo.");
        else toast.success(`Hoja actualizada: ${data.rows_processed} ${data.rows_processed === 1 ? "fila" : "filas"} guardadas.`);
        await refresh();
        return data;
      } catch {
        toast.error("No pudimos actualizar la hoja. Revisa tu conexión y prueba de nuevo.");
        return null;
      } finally {
        setLegacyBusy((p) => ({ ...p, [connectionId]: false }));
      }
    },
    [companyId, refresh]
  );

  const removeConnection = useCallback(
    async (connectionId: string): Promise<boolean> => {
      if (!companyId) return false;
      try {
        const res = await fetch(REMOVE_SHEET_CONNECTION_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ company_id: companyId, connection_id: connectionId }),
        });
        if (await handleMembershipError(res)) return false;
        if (!res.ok) {
          const err = await parseSheetsError(res);
          toast.error(err.message ?? "No pudimos eliminar la hoja. Prueba de nuevo.");
          return false;
        }
        toast.success("Hoja eliminada.");
        await refresh();
        return true;
      } catch {
        toast.error("No pudimos eliminar la hoja. Revisa tu conexión y prueba de nuevo.");
        return false;
      }
    },
    [companyId, refresh]
  );

  // ---- Cuentas de Google
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const connectGoogle = useCallback(async () => {
    if (!companyId) return;
    setConnectingGoogle(true);
    try {
      const res = await fetch(CONNECT_SHEETS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId }),
      });
      if (!res.ok) {
        const err = await parseSheetsError(res);
        if (err.sourceDisabled) await accountsQ.refetch();
        else toast.error(err.message ?? "No pudimos iniciar la conexión con Google. Prueba de nuevo.");
        return;
      }
      if (await handleMembershipError(res)) return;
      const data = await res.json();
      const authUrl = safeGoogleAuthUrl(data?.auth_url);
      if (authUrl) window.location.href = authUrl;
      else toast.error("No pudimos iniciar la conexión con Google. Prueba de nuevo.");
    } catch {
      toast.error("No pudimos iniciar la conexión con Google. Revisa tu conexión y prueba de nuevo.");
    } finally {
      setConnectingGoogle(false);
    }
  }, [companyId, accountsQ]);

  const disconnectAccount = useCallback(
    async (account: GoogleAccount): Promise<boolean> => {
      if (!companyId) return false;
      try {
        const res = await fetch(DISCONNECT_SHEETS_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ company_id: companyId, account_id: account.account_id }),
        });
        if (await handleMembershipError(res)) return false;
        if (!res.ok) {
          toast.error("No pudimos desconectar la cuenta. Prueba de nuevo.");
          return false;
        }
        toast.success("Cuenta desconectada.");
        await refresh();
        return true;
      } catch {
        toast.error("No pudimos desconectar la cuenta. Revisa tu conexión y prueba de nuevo.");
        return false;
      }
    },
    [companyId, refresh]
  );

  return {
    accounts: accountsQ.data?.accounts ?? [],
    sourceEnabled: accountsQ.data?.source_enabled ?? true,
    connections: connectionsQ.data ?? [],
    targets: targetsQ.data ?? [],
    imports,
    degradedWarning,
    manualLogs: logsQ.data ?? [],
    manualLogsFailed: logsQ.isError,
    loading: isOwner ? accountsQ.isLoading || connectionsQ.isLoading || targetsQ.isLoading || importsQ.isLoading : importsQ.isLoading,
    ownerDataFailed: isOwner && (accountsQ.isError || connectionsQ.isError || targetsQ.isError),
    importsFailed: importsQ.isError,
    hasMoreImports: !!importsQ.hasNextPage,
    loadingMoreImports: importsQ.isFetchingNextPage,
    loadMoreImports: () => importsQ.fetchNextPage(),
    refresh,
    outcomes,
    clearOutcome,
    busyTargets,
    resync,
    saveSettings,
    legacyBusy,
    syncLegacy,
    removeConnection,
    connectingGoogle,
    connectGoogle,
    disconnectAccount,
  };
}
