import type { ReactNode } from "react";
import { safeGoogleAuthUrl } from "@/lib/safeUrl";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { toast } from "sonner";
import { CheckCircle2, AlertCircle, AlertTriangle, Plug, Lock, FileSpreadsheet, Unlink, ArrowRight } from "lucide-react";
import {
  LIST_GOOGLE_ACCOUNTS_URL,
  CONNECT_SHEETS_URL,
  DISCONNECT_SHEETS_URL,
  parseSheetsError,
  type GoogleAccount,
  type GoogleAccountsResponse,
} from "@/lib/sheetsIntegration";
import { PremiumLockedNotice } from "@/components/PremiumLockedNotice";
import { CONNECT_SHEET_URL } from "@/lib/metricsNavigation";
import { handleMembershipError } from "@/lib/membership";
import { ClaudeMark } from "@/components/ClaudeMark";
import { Badge } from "@/components/ds";
import { PREMIUM_OFFER } from "@/lib/planCopy";
import { claudeConnectSubject, planContactMailto } from "@/lib/plans";
import { track } from "@/lib/analytics";

const SHEETS = {
  name: "Google Sheets",
  description: "Sincroniza tus métricas desde una planilla en vez de cargarlas a mano.",
  href: "/metrics?tab=sources&section=planillas",
};

export function IntegrationsSection({ headerAction, showSheets = true, claude = "open", isOwner = false }: { headerAction?: ReactNode; showSheets?: boolean; claude?: "open" | "locked" | "hidden"; isOwner?: boolean } = {}) {
  const navigate = useNavigate();
  const { company_id, role, company_name, fund_name } = useAuth();
  const [sheetsAccounts, setSheetsAccounts] = useState<GoogleAccount[]>([]);
  const [sheetsSourcePaused, setSheetsSourcePaused] = useState(false);
  const [loadingSheets, setLoadingSheets] = useState(showSheets);
  const [sheetsLoadFailed, setSheetsLoadFailed] = useState(false);
  const [connectingSheets, setConnectingSheets] = useState(false);
  const [confirmDisconnectAccount, setConfirmDisconnectAccount] = useState<GoogleAccount | null>(null);
  const [disconnectingAccountId, setDisconnectingAccountId] = useState<string | null>(null);

  const loadSheetsStatus = async () => {
    if (!showSheets || !company_id) {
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
          return;
        }
        toast.error(err.message ?? "No se pudo iniciar la conexión con Google");
        return;
      }
      if (await handleMembershipError(res)) return;
      const data = await res.json();
      const authUrl = safeGoogleAuthUrl(data?.auth_url);
      if (authUrl) window.location.href = authUrl;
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
    <section className="space-y-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-medium">Integraciones</h2>
          {headerAction}
        </div>
        <p className="text-xs text-text-secondary mt-1">
          Conecta tus herramientas con CloudValley.
        </p>
      </div>

      {!showSheets ? null : (
        <div className="space-y-3">
          <div className="rounded-card border border-border bg-surface-card p-5">
            <div className="flex items-center gap-2">
              <FileSpreadsheet strokeWidth={1.5} className="size-4 text-text-secondary" />
              <span className="text-base font-medium">{SHEETS.name}</span>
            </div>
            <p className="text-xs text-text-secondary mt-1">{SHEETS.description}</p>

            {loadingSheets && <Skeleton className="mt-3 h-8 w-surface-xs max-w-full" aria-label="Cargando…" role="status" />}

            {sheetsLoadFailed && (
              <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-xs text-danger">
                <AlertCircle strokeWidth={1.5} className="size-4 shrink-0" aria-hidden />
                <span>No pudimos consultar tus cuentas de Google. Prueba de nuevo en un momento.</span>
                <Button size="sm" variant="outline" onClick={loadSheetsStatus}>
                  Reintentar
                </Button>
              </div>
            )}

            {sheetsSourcePaused && <PremiumLockedNotice className="mt-3" />}

            {/* Entrada única para conectar la primera planilla (A3): Fuentes de datos se abre aunque todavía no haya ninguna. */}
            {!loadingSheets && !sheetsSourcePaused && !sheetsLoadFailed && sheetsAccounts.length === 0 && (
              <div className="mt-3">
                <Button size="sm" onClick={() => navigate(CONNECT_SHEET_URL)}>
                  <Plug /> Conectar una planilla
                </Button>
              </div>
            )}

            {!sheetsSourcePaused && sheetsAccounts.length > 0 && (
              <div className="mt-3 space-y-2">
                {sheetsAccounts.map((a) => (
                  <div key={a.account_id} className="flex items-center justify-between gap-2 text-xs border border-border rounded-btn px-2 py-2">
                    <span className="truncate">{a.google_account_email}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {a.reconnect_required ? (
                        <Button size="sm" variant="outline" onClick={connectSheets} disabled={connectingSheets}>
                          <AlertTriangle className="size-4 mr-1" /> Reconectar
                        </Button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs uppercase tracking-normal text-text">
                          <CheckCircle2 className="size-4" /> Conectada
                        </span>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDisconnectAccount(a)}
                        disabled={disconnectingAccountId === a.account_id}
                      >
                        <Unlink className="size-4 mr-1" /> Desconectar
                      </Button>
                    </div>
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={connectSheets} disabled={connectingSheets}>
                  <Plug /> Conectar otra cuenta
                </Button>
              </div>
            )}

            {sheetsAccounts.length > 0 && (
              <button
                type="button"
                onClick={() => navigate(SHEETS.href)}
                className="text-xs text-text hover:underline mt-3 inline-flex min-h-control-touch items-center gap-1"
              >
                Gestiona tus hojas conectadas en Fuentes <ArrowRight className="size-4" strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>
      )}

      {claude !== "hidden" && (
        <div className="rounded-card border border-border bg-surface-card p-5">
          <div className="flex items-center gap-2">
            <ClaudeMark />
            <span className="text-base font-medium">Claude</span>
            {claude === "locked" && (
              <Badge icon={<Lock aria-hidden />}>Premium</Badge>
            )}
          </div>
          <p className="text-xs text-text-secondary mt-1">
            {role === "investor"
              ? "Estamos preparando la conexión para consultar desde Claude lo que las startups comparten con tu fondo."
              : "Estamos preparando la conexión para consultar y cargar tus métricas desde Claude."}
          </p>
          {claude === "locked" ? (
            <div className="mt-3">
              {isOwner ? (
                <Button asChild size="sm" variant="outline">
                  <Link to="/plan">Ver Premium</Link>
                </Button>
              ) : (
                <p className="text-xs text-text-secondary">{PREMIUM_OFFER.member}</p>
              )}
            </div>
          ) : (
            <>
          {/* Puerta de prueba: el equipo activa la conexión a mano; no se simula ningún estado conectado. */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button asChild size="sm" variant="outline">
              <a href={planContactMailto(claudeConnectSubject(role === "investor" ? fund_name : company_name))} aria-describedby="claude-activacion" onClick={() => track("claude_connect_clicked")}>
                Conectar con Claude
              </a>
            </Button>
            <span id="claude-activacion" className="text-xs text-text-secondary">La activamos contigo cuando esté lista. Se abre un correo a team@cloudvalley.vc.</span>
          </div>
            </>
          )}
        </div>
      )}

      <ConfirmationDialog
        open={!!confirmDisconnectAccount}
        onOpenChange={(o) => !o && setConfirmDisconnectAccount(null)}
        title="Desconectar cuenta de Google"
        description={
          confirmDisconnectAccount
            ? `Se revoca el acceso de CloudValley a ${confirmDisconnectAccount.google_account_email} y se corta la sincronización automática de sus hojas mapeadas (no se borran: si reconectas esta misma cuenta después, siguen desde donde quedaron).`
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
