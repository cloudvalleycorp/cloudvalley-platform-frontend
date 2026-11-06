import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { SkeletonSection } from "@/components/SkeletonSection";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { toast } from "sonner";
import { CheckCircle2, AlertCircle, AlertTriangle, Plug, FileSpreadsheet, Unlink, ArrowRight } from "lucide-react";
import {
  LIST_GOOGLE_ACCOUNTS_URL,
  CONNECT_SHEETS_URL,
  DISCONNECT_SHEETS_URL,
  parseSheetsError,
  type GoogleAccount,
  type GoogleAccountsResponse,
} from "@/lib/sheetsIntegration";
import { handleMembershipError } from "@/lib/membership";

const SHEETS = {
  name: "Google Sheets",
  description: "Sincronizá tus métricas desde una planilla en vez de cargarlas a mano.",
  href: "/metrics?tab=sources&section=planillas",
};

export function IntegrationsSection() {
  const navigate = useNavigate();
  const { company_id } = useAuth();
  const [sheetsAccounts, setSheetsAccounts] = useState<GoogleAccount[]>([]);
  const [sheetsSourcePaused, setSheetsSourcePaused] = useState(false);
  const [loadingSheets, setLoadingSheets] = useState(true);
  const [sheetsLoadFailed, setSheetsLoadFailed] = useState(false);
  const [connectingSheets, setConnectingSheets] = useState(false);
  const [confirmDisconnectAccount, setConfirmDisconnectAccount] = useState<GoogleAccount | null>(null);
  const [disconnectingAccountId, setDisconnectingAccountId] = useState<string | null>(null);

  const loadSheetsStatus = async () => {
    if (!company_id) {
      setLoadingSheets(false);
      return;
    }
    setLoadingSheets(true);
    setSheetsLoadFailed(false);
    try {
      const res = await fetch(`${LIST_GOOGLE_ACCOUNTS_URL}?company_id=${encodeURIComponent(company_id)}`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = (await res.json()) as GoogleAccountsResponse;
        setSheetsAccounts(Array.isArray(data?.accounts) ? data.accounts : []);
        setSheetsSourcePaused(data?.source_enabled === false);
      } else {
        setSheetsLoadFailed(true);
      }
    } catch {
      setSheetsLoadFailed(true);
    } finally {
      setLoadingSheets(false);
    }
  };

  // Permisos de conexión (baja frecuencia) — se manejan acá mismo, sin
  // saltar a /growth-tracker/sheets. Gestión de hojas/mapeo (alta
  // frecuencia) vive en Metrics > Fuentes de datos, ver el link más abajo.
  const connectSheets = async () => {
    if (!company_id) return;
    setConnectingSheets(true);
    try {
      const res = await fetch(CONNECT_SHEETS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id }),
      });
      if (res.status === 400) {
        const err = await parseSheetsError(res);
        if (err.sourceDisabled) {
          setSheetsSourcePaused(true);
          toast.error("Un administrador de CloudValley pausó esta fuente. Pedile que la reactive.");
          return;
        }
        toast.error(err.message ?? "No se pudo iniciar la conexión con Google");
        return;
      }
      if (await handleMembershipError(res)) return;
      const data = await res.json();
      if (data?.auth_url) window.location.href = data.auth_url;
      else toast.error("No se pudo iniciar la conexión con Google");
    } catch {
      toast.error("No se pudo iniciar la conexión con Google");
    } finally {
      setConnectingSheets(false);
    }
  };

  const disconnectSheetsAccount = async () => {
    if (!company_id || !confirmDisconnectAccount) return;
    const accountId = confirmDisconnectAccount.account_id;
    setDisconnectingAccountId(accountId);
    try {
      const res = await fetch(DISCONNECT_SHEETS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id, account_id: accountId }),
      });
      if (await handleMembershipError(res)) return;
      toast.success("Cuenta desconectada");
      setConfirmDisconnectAccount(null);
      await loadSheetsStatus();
    } catch {
      toast.error("No se pudo desconectar la cuenta");
    } finally {
      setDisconnectingAccountId(null);
    }
  };

  useEffect(() => {
    loadSheetsStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company_id]);

  return (
    <section className="mt-12 pt-8 border-t border-border space-y-4">
      <div>
        <h2 className="text-sm font-medium">Integraciones</h2>
        <p className="text-xs text-muted-foreground mt-1">
          Conectá tu planilla para que las métricas se actualicen solas.
        </p>
      </div>

      {loadingSheets ? (
        <SkeletonSection rows={2} columns={2} />
      ) : (
        <div className="space-y-3">
          <div className="border border-border rounded-lg p-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet size={14} strokeWidth={1.5} className="text-muted-foreground" />
              <span className="text-sm font-medium">{SHEETS.name}</span>
              {sheetsSourcePaused && (
                <span className="inline-flex items-center gap-1 text-[0.6875rem] uppercase tracking-wide text-muted-foreground bg-surface px-1.5 py-0.5 rounded">
                  <AlertTriangle size={10} /> Pausado
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">{SHEETS.description}</p>

            {sheetsLoadFailed && (
              <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-xs text-destructive-dark">
                <AlertCircle size={14} strokeWidth={1.5} className="shrink-0" aria-hidden />
                <span>No pudimos consultar tus cuentas de Google. Probá de nuevo en un momento.</span>
                <Button size="sm" variant="outline" onClick={loadSheetsStatus}>
                  Reintentar
                </Button>
              </div>
            )}

            {sheetsSourcePaused && (
              <p className="text-xs text-muted-foreground mt-2">
                Un administrador de CloudValley la desactivó temporalmente.
              </p>
            )}

            {/* M14: Google Sheets es una función premium por empresa (D56). La Tarea M14
                agrega src/lib/features.ts y el aviso "Esta función es premium. Hablá con el
                equipo de soporte para subir de plan."; acá se condiciona la acción de conectar. */}
            {!sheetsSourcePaused && !sheetsLoadFailed && sheetsAccounts.length === 0 && (
              <div className="mt-3">
                <Button size="sm" onClick={connectSheets} disabled={connectingSheets}>
                  <Plug size={12} className="mr-1" /> {connectingSheets ? "Conectando…" : "Conectar cuenta de Google"}
                </Button>
              </div>
            )}

            {!sheetsSourcePaused && sheetsAccounts.length > 0 && (
              <div className="mt-3 space-y-2">
                {sheetsAccounts.map((a) => (
                  <div key={a.account_id} className="flex items-center justify-between gap-2 text-xs border border-border/60 rounded-md px-2.5 py-1.5">
                    <span className="truncate">{a.google_account_email}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {a.reconnect_required ? (
                        <Button size="sm" variant="outline" onClick={connectSheets} disabled={connectingSheets}>
                          <AlertTriangle size={10} className="mr-1" /> Reconectar
                        </Button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[0.6875rem] uppercase tracking-wide text-foreground">
                          <CheckCircle2 size={10} /> Conectada
                        </span>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDisconnectAccount(a)}
                        disabled={disconnectingAccountId === a.account_id}
                      >
                        <Unlink size={10} className="mr-1" /> Desconectar
                      </Button>
                    </div>
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={connectSheets} disabled={connectingSheets}>
                  <Plug size={12} className="mr-1" /> Conectar otra cuenta
                </Button>
              </div>
            )}

            {sheetsAccounts.length > 0 && (
              <button
                type="button"
                onClick={() => navigate(SHEETS.href)}
                className="text-xs text-primary-dark hover:underline mt-3 inline-flex min-h-11 items-center gap-1"
              >
                Gestioná tus hojas conectadas en Fuentes <ArrowRight size={11} strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={!!confirmDisconnectAccount}
        onOpenChange={(o) => !o && setConfirmDisconnectAccount(null)}
        title="Desconectar cuenta de Google"
        description={
          confirmDisconnectAccount
            ? `Se revoca el acceso de CloudValley a ${confirmDisconnectAccount.google_account_email} y se corta la sincronización automática de sus hojas mapeadas (no se borran: si reconectás esta misma cuenta después, siguen desde donde quedaron).`
            : ""
        }
        confirmLabel="Desconectar"
        variant="destructive"
        busy={!!disconnectingAccountId}
        onConfirm={disconnectSheetsAccount}
      />
    </section>
  );
}
