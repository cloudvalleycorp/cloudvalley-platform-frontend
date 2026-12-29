import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { Button, Card, Skeleton, SkeletonGroup } from "@/components/ds";
import { AuthShell, AuthTitle } from "@/components/brand/AuthShell";
import { LoadingState } from "@/components/LoadingState";
import { LoginRedirect } from "@/components/LoginRedirect";
import { ReauthPanel } from "@/components/settings/memory/ReauthPanel";
import { useAuth } from "@/contexts/AuthContext";
import {
  accessOrigin,
  checkTx,
  cleanClientName,
  completeTx,
  decideAllow,
  denyTx,
  durationDays,
  fetchConsentInfo,
  isTxId,
  navigateTo,
  type ConsentInfo,
} from "@/lib/mcpConsent";
import { CLIENT_FALLBACK, mcpConsentText as t, type OrgKind } from "@/lib/mcpConsentText";

// Pantalla "Permitir" (docs/mcp/spec-pantalla-permitir.md v3.5). Ruta `/conectar-ia/<tx_id>`.
// Orden fijo: check -> consent-info -> prioridad al pintar (4.1 a 4.4). Permitir: decide -> complete -> location.assign.
// `bind_token` vive solo en un ref (memoria): nunca en la URL, en storage ni en la analítica. El `ticket` no sale de la función `allow`.

type Reason = "limit" | "plan_no_ai" | "admin" | "no_org" | "owners_only" | "org_changed" | "not_enabled" | "unavailable" | "other";

type View =
  | { kind: "loading" }
  | { kind: "link" }
  | { kind: "unverified" }
  | { kind: "no_config" }
  | { kind: "consent"; info: ConsentInfo }
  | { kind: "reauth" }
  | { kind: "reject"; reason: Reason }
  | { kind: "finish_failed" }
  | { kind: "session_ended" };

const REASON_BY_CODE: Record<string, Reason | "link" | "unverified" | "reauth"> = {
  limit_connections: "limit",
  plan_no_ai: "plan_no_ai",
  role_not_allowed: "admin", // se afina por el rol de la propia sesión (admin o sin organización)
  no_org_active: "no_org",
  no_organization: "no_org",
  member_not_allowed: "owners_only",
  org_changed: "org_changed",
  org_not_enabled: "not_enabled",
  account_not_ok: "not_enabled",
  mcp_disabled: "unavailable",
  config_invalid: "unavailable",
  client_unavailable: "other",
  id_not_supported: "other",
  check_failed: "unverified",
  reauth_required: "reauth",
  tx_not_available: "link",
  tx_not_found: "link",
};

type Unauthorized = { kind: "unauthorized"; code: string | null };

export default function ConnectAi() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  return <ConsentFlow />;
}

function ConsentFlow() {
  const { txId } = useParams<{ txId: string }>();
  const { role, is_owner, refreshSession, email } = useAuth();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [client, setClient] = useState(CLIENT_FALLBACK);
  const [busy, setBusy] = useState<"allow" | "deny" | null>(null);
  const [denyError, setDenyError] = useState(false);
  // `refreshSession` del proveedor cambia de identidad en cada render: se lee desde un ref para que `load` no se recree
  // (recrearlo reabre el candado de un solo `decide` y descarta el bind_token).
  const authRef = useRef({ role, is_owner, email, refreshSession });
  authRef.current = { role, is_owner, email, refreshSession };
  const bind = useRef<string | null>(null);
  const run = useRef(0);
  const sending = useRef(false);
  const alive = useRef(true);
  const kind: OrgKind = role === "investor" ? "fondo" : "startup";
  const tx = isTxId(txId) ? txId : null;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /**
   * Llama a `api`; ante un 401 sin `reauth_required` renueva la sesión y reintenta una sola vez (un 401 no aprobó nada).
   * `guard` (solo al decidir): si la pantalla ya no está vigente o la identidad cambió al renovar, no se reintenta.
   */
  const withSession = useCallback(
    async <R extends { kind: string }>(
      call: () => Promise<R | Unauthorized>,
      guard?: { valid: () => boolean },
    ): Promise<R | Unauthorized | { kind: "ended" } | { kind: "aborted" } | { kind: "identity_changed" }> => {
      const first = await call();
      if (first.kind !== "unauthorized") return first;
      if ((first as Unauthorized).code === "reauth_required") return first;
      const before = authRef.current;
      if (!(await authRef.current.refreshSession())) return { kind: "ended" };
      if (guard) {
        // Deja que el proveedor aplique la sesión renovada antes de comparar quién es.
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (!guard.valid()) return { kind: "aborted" };
        const after = authRef.current;
        if (after.email !== before.email || after.role !== before.role || after.is_owner !== before.is_owner) return { kind: "identity_changed" };
      }
      const second = await call();
      if (second.kind !== "unauthorized") return second;
      return (second as Unauthorized).code === "reauth_required" ? second : { kind: "ended" };
    },
    [],
  );

  const rejectView = useCallback(
    (code: string): View => {
      const mapped = REASON_BY_CODE[code];
      if (!mapped) {
        // Un código nuevo del backend nunca deja la pantalla en blanco: se trata como "otros rechazos". Solo se registra el código.
        if (/^[a-z0-9_]{1,40}$/.test(code)) console.warn("mcp_consent_unknown_code", code);
        return { kind: "reject", reason: "other" };
      }
      if (mapped === "link") return { kind: "link" };
      if (mapped === "unverified") return { kind: "unverified" };
      if (mapped === "reauth") return { kind: "reauth" };
      if (code === "role_not_allowed") return { kind: "reject", reason: authRef.current.role === "admin" ? "admin" : "no_org" };
      return { kind: "reject", reason: mapped };
    },
    [],
  );

  const load = useCallback(async () => {
    const id = ++run.current;
    const stale = () => !alive.current || id !== run.current;
    bind.current = null;
    sending.current = false;
    setBusy(null);
    setDenyError(false);
    setView({ kind: "loading" });
    if (!tx) return setView({ kind: "link" });
    const origin = accessOrigin();
    if (!origin) return setView({ kind: "no_config" });

    const checked = await checkTx(origin, tx);
    if (stale()) return;
    if (checked.kind === "link") return setView({ kind: "link" });
    if (checked.kind === "unverified") return setView({ kind: "unverified" });
    bind.current = checked.bindToken;

    const info = await withSession(() => fetchConsentInfo(tx, checked.bindToken));
    if (stale()) return;
    switch (info.kind) {
      case "not_found":
        return setView({ kind: "link" });
      case "transient":
        return setView({ kind: "unverified" });
      case "ended":
        return setView({ kind: "session_ended" });
      case "unauthorized":
        return setView({ kind: "reauth" });
      case "reject":
        setClient((info as { clientName: string }).clientName);
        return setView(rejectView((info as { code: string }).code));
      case "ok": {
        const data = (info as { info: ConsentInfo }).info;
        setClient(data.clientName);
        // 4.1 a 4.4: rechazo, límite, reautenticación, página.
        if (data.limitConnections) return setView({ kind: "reject", reason: "limit" });
        if (data.reauthRequired) return setView({ kind: "reauth" });
        return setView({ kind: "consent", info: data });
      }
    }
  }, [tx, withSession, rejectView]);

  useEffect(() => {
    void load();
    return () => {
      run.current += 1;
      bind.current = null;
    };
  }, [load]);

  const allow = async () => {
    const origin = accessOrigin();
    if (sending.current || !tx || !origin || !bind.current) return;
    sending.current = true; // un solo envío: no se reintenta `decide` solo
    setBusy("allow");
    const token = bind.current;
    const gen = run.current;
    const current = () => alive.current && gen === run.current;
    const decided = await withSession(() => decideAllow(tx, token), { valid: current });
    if (!current()) return;
    switch (decided.kind) {
      case "aborted":
        return;
      case "identity_changed":
        // Otra cuenta: no se decide por ella. Se vuelve a pedir la información y hace falta un clic nuevo.
        return void load();
      case "ok": {
        const done = await completeTx(origin, tx, (decided as { ticket: string }).ticket);
        if (!current()) return;
        if (done.kind === "ok") return navigateTo(done.redirectTo); // la pantalla queda bloqueada mientras el navegador sale
        return setView({ kind: "finish_failed" });
      }
      case "reject":
        setClient((decided as { clientName: string }).clientName);
        return setView(rejectView((decided as { code: string }).code));
      case "not_found":
        return setView({ kind: "link" });
      case "unauthorized":
        return setView({ kind: "reauth" });
      case "ended":
        return setView({ kind: "session_ended" });
      default:
        sending.current = false;
        setBusy(null);
        return setView({ kind: "unverified" });
    }
  };

  const deny = async () => {
    const origin = accessOrigin();
    if (sending.current || !tx || !origin) return;
    sending.current = true;
    setBusy("deny");
    setDenyError(false);
    const gen = run.current;
    const out = await denyTx(origin, tx);
    if (!alive.current || gen !== run.current) return;
    if (out.kind === "ok") return navigateTo(out.redirectTo);
    sending.current = false;
    setBusy(null);
    if (out.kind === "gone") return setView({ kind: "link" });
    setDenyError(true);
  };

  const back = (
    <Button variant="secondary" size="md" onClick={() => void deny()} loading={busy === "deny"} disabled={busy !== null}>
      {busy === "deny" ? t.back_to_client_busy(client) : t.back_to_client(client)}
    </Button>
  );
  const goHome = (
    <Button variant="secondary" size="md" asChild>
      <Link to="/">{t.go_cloudvalley}</Link>
    </Button>
  );
  const goTo = (to: string, label: string, primary = true) => (
    <Button variant={primary ? "primary" : "secondary"} size="md" asChild>
      <Link to={to}>{label}</Link>
    </Button>
  );
  const denyAlert = denyError ? (
    <p role="alert" className="text-sm text-danger">
      {t.back_failed(client)}
    </p>
  ) : null;
  const panel = (message: ReactNode, actions: ReactNode) => (
    <AuthShell>
      <AuthTitle title={t.state_title} long />
      <Card>
        <div className="space-y-4">
          <p role="alert" className="text-base text-text">
            {message}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">{actions}</div>
          {denyAlert}
        </div>
      </Card>
    </AuthShell>
  );

  switch (view.kind) {
    case "loading":
      return (
        <AuthShell>
          <AuthTitle title={t.state_title} long />
          <Card>
            <SkeletonGroup label={t.loading_label} className="space-y-3">
              <Skeleton width="full" />
              <Skeleton width="lg" />
            </SkeletonGroup>
          </Card>
        </AuthShell>
      );
    case "link":
      return panel(t.link, goHome);
    case "no_config":
      return panel(t.unavailable_no_config, goHome);
    case "unverified":
      return panel(
        t.verify_failed,
        <>
          <Button variant="primary" size="md" onClick={() => void load()}>
            {t.retry}
          </Button>
          {back}
        </>,
      );
    case "finish_failed":
      return panel(t.finish_failed(client), back);
    case "session_ended":
      return panel(t.session_ended(client), back);
    case "reauth":
      return (
        <AuthShell>
          <AuthTitle title={t.state_title} long />
          <Card>
            <ReauthPanel
              body={(address) => t.reauth_body(client, address)}
              next={`/conectar-ia/${tx ?? ""}`}
              actionLabel={t.reauth_action}
              sentText={t.reauth_sent}
              noEmailText={t.reauth_no_email(client)}
              secondary={back}
            />
            {denyAlert}
          </Card>
        </AuthShell>
      );
    case "reject": {
      const r = view.reason;
      const settings = goTo("/settings/conexiones-ia", t.go_settings);
      if (r === "limit") return panel(is_owner ? t.limit_owner(client) : t.limit_member(client, kind), <>{settings}{back}</>);
      if (r === "plan_no_ai")
        return panel(is_owner ? t.plan_no_ai_owner(client) : t.plan_no_ai_member(client), <>{is_owner ? goTo("/plan", t.go_plan) : null}{back}</>);
      if (r === "admin") return panel(t.admin_role(client), <>{back}{goHome}</>);
      if (r === "no_org") return panel(t.no_org(client), <>{goTo("/invitations", t.go_invitations)}{back}</>);
      if (r === "owners_only") return panel(t.owners_only(client, kind), back);
      if (r === "org_changed") return panel(t.org_changed(client), back);
      if (r === "not_enabled") return panel(t.not_enabled(kind), back);
      if (r === "unavailable") return panel(t.unavailable(client), back);
      return panel(t.other(client), back);
    }
    case "consent": {
      const info = view.info;
      const orgKind: OrgKind = info.orgKind ?? kind;
      const submitting = busy !== null;
      return (
        <AuthShell>
          <AuthTitle title={t.title(client)} subtitle={t.warning} long />
          <Card>
            <div className="space-y-3">
              <p className="text-base text-text">{t.who(email?.trim() || null, info.orgName, orgKind, info.isOwner)}</p>
              <p className="text-base text-text-secondary">{orgKind === "fondo" ? t.can_fund : t.can_startup}</p>
              <p className="text-base text-text-secondary">{t.other_apps(client, orgKind)}</p>
              <p className="text-base text-text-secondary">{t.duration(client, durationDays(info.connectionExpiresAt))}</p>
              {info.replacesExisting && <p className="text-base text-text">{t.replaces(client)}</p>}
              {orgKind === "fondo" && <p className="text-base text-text-secondary">{t.fund_memory}</p>}
              <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                <Button variant="primary" size="md" onClick={() => void allow()} loading={busy === "allow"} disabled={submitting}>
                  {busy === "allow" ? t.allow_busy(client) : t.allow(client)}
                </Button>
                <Button variant="secondary" size="md" onClick={() => void deny()} loading={busy === "deny"} disabled={submitting}>
                  {busy === "deny" ? t.deny_busy : t.deny}
                </Button>
              </div>
              {denyAlert}
            </div>
          </Card>
        </AuthShell>
      );
    }
  }
}
