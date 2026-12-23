import { resetAnalytics } from "@/lib/analytics";
import { parseSessionLegal, type LegalPending, type SessionLegal } from "@/lib/legal";
import { clearInviteParams } from "@/hooks/useInviteParams";
import { forgetPendingMembership } from "@/lib/membership";
import { createContext, useContext, useRef, useEffect, useState, ReactNode } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { API_BASE_URL } from "@/lib/apiConfig";
import { resetReadOnly } from "@/lib/readOnly";
import { portfolioFromSession } from "@/lib/portfolio";
import { fetchSession } from "@/lib/sessionFetch";

export const GET_SESSION_URL = `${API_BASE_URL}/get-session`;
export const REFRESH_SESSION_URL = `${API_BASE_URL}/refresh-session`;
export const LOGOUT_URL = `${API_BASE_URL}/logout`;
export const REQUEST_MAGIC_LINK_URL = `${API_BASE_URL}/request-magic-link`;
const GET_MY_ORGANIZATION_URL = `${API_BASE_URL}/get-my-organization`;

export type Role = "admin" | "user" | "investor";
export type CanCreate = "startup" | "fund" | null;

// Minimal shape kept for backwards-compat with existing pages that read user.id / user.email.
// `id` is set to `company_id` when available (else email) so TS keeps compiling; data queries
// that still rely on the legacy auth.uid() are marked with TODOs to migrate later.
export type AuthUser = { id: string; email: string };
// Contrato confirmado por backend 2026-09-19: additivo, portfolio_company_ids/
// portfolio_company_names siguen igual — solo agrega logo_url por empresa.
// null cuando role !== "investor". logo_url es signed URL de ~60min, nunca
// cachearla más allá de esta sesión en memoria. Portfolios de más de 60
// empresas: las primeras 60 traen logo_url real, el resto viene con
// company_id/name completos pero logo_url: null (la lista nunca se trunca).
export type PortfolioCompanyWithLogo = { company_id: string; name: string; logo_url: string | null };
type SessionData = {
  email?: string; role?: Role; user_id?: string; full_name?: string; user_full_name?: string; name?: string;
  company_id?: string; company_name?: string; fund_id?: string; fund_name?: string; is_owner?: boolean;
  portfolio_company_ids?: string[]; portfolio_company_names?: string[]; portfolio_companies?: PortfolioCompanyWithLogo[] | null;
  avatar_url?: string; role_title?: string; linkedin_url?: string;
  onboarding?: { can_create?: string | null } | null;
  // Aditivo de get-session: bool para investor, null para otros roles; ausente en backends viejos.
  fund_links_enabled?: boolean | null;
  // Aditivo de get-session (D119). refresh-session no lo trae: ausente conserva el valor anterior.
  legal?: unknown;
  // Cuenta eliminada con borrado pendiente (D131): el servidor la expone con estado y fecha de borrado definitivo.
  status?: string; deleted_at?: string | null; purge_after?: string | null; connections_will_stay_disconnected?: boolean; membership_revoked?: boolean;
};
/** Cuenta que la propia persona eliminó y todavía se puede restaurar (D131): cuándo lo pidió y hasta cuándo puede recuperarla. */
export type DeletedPending = { deletedAt: string | null; purgeAfter: string | null; connectionsStayDisconnected: boolean; membershipRevoked?: boolean };
/** 5xx, o el 403 de la aceptación legal (un servidor sin la exención en get-session): fallos que ingresar de nuevo no arregla. */
async function isTemporaryFailure(res: Response): Promise<boolean> {
  if (res.status >= 500) return true;
  if (res.status !== 403) return false;
  const body = (await res.clone().json().catch(() => null)) as { code?: unknown } | null;
  return body?.code === "terms_acceptance_required";
}

type OrganizationSessionData = { full_name?: string; user_full_name?: string; member_full_name?: string; user_name?: string };

type AuthContextType = {
  user: AuthUser | null;
  session: null;
  loading: boolean;
  role: Role | null;
  email: string | null;
  user_id: string | null;
  full_name: string | null;
  company_id: string | null;
  company_name: string | null;
  fund_id: string | null;
  fund_name: string | null;
  is_owner: boolean;
  portfolio_company_ids: string[];
  portfolio_company_names: string[];
  // Solo investor — logo_url por empresa, para catálogos/cards. Ver
  // PortfolioCompanyWithLogo. Vacío para founder/admin.
  portfolio_companies: PortfolioCompanyWithLogo[];
  isAdmin: boolean;
  isOrgViewer: boolean;
  // avatar_url es una signed URL con vencimiento (~60min) — nunca cachearla
  // más allá de esta sesión en memoria; refreshSession() la vuelve a pedir.
  avatar_url: string | null;
  role_title: string | null;
  linkedin_url: string | null;
  // `onboarding.can_create` de get-session: lo que esta cuenta sin organización puede crear por sí misma. null = nada (registro cerrado o no aplica).
  can_create: CanCreate;
  // `fund_links_enabled` de get-session: true/false para un investor, null para otros roles, undefined si el backend no lo envía. Úsalo con `fundLinksVisible`.
  fund_links_enabled: boolean | null | undefined;
  /** Estado legal de get-session: undefined si el backend no lo envía, null si no pudo leerlo. */
  legal?: SessionLegal | null;
  /** Cuenta eliminada con borrado pendiente: la plataforma solo ofrece restaurarla. */
  deletedPending?: DeletedPending | null;
  /** true: no se pudo comprobar la sesión. La compuerta ofrece reintentar en lugar de mandar a ingresar. */
  sessionUnavailable?: boolean;
  /** Aplica la respuesta de POST /legal (pendientes que quedan). */
  applyLegalAcceptance: (pending: LegalPending[], marketingOptIn: boolean | null) => void;
  /** Vuelve a leer `legal` de get-session; false si no se pudo. */
  reloadLegal: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  // Opcional: en tests el proveedor puede montarse sin QueryClient.
  const queryClient = useContext(QueryClientContext);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<Role | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [fullName, setFullName] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [fundId, setFundId] = useState<string | null>(null);
  const [fundName, setFundName] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [portfolioIds, setPortfolioIds] = useState<string[]>([]);
  const [portfolioNames, setPortfolioNames] = useState<string[]>([]);
  const [portfolioCompanies, setPortfolioCompanies] = useState<PortfolioCompanyWithLogo[]>([]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [roleTitle, setRoleTitle] = useState<string | null>(null);
  const [linkedinUrl, setLinkedinUrl] = useState<string | null>(null);
  const [canCreate, setCanCreate] = useState<CanCreate>(null);
  const [fundLinksEnabled, setFundLinksEnabled] = useState<boolean | null | undefined>(undefined);
  const [legal, setLegal] = useState<SessionLegal | null | undefined>(undefined);
  const [deletedPending, setDeletedPending] = useState<DeletedPending | null>(null);
  // El servidor no pudo decir si hay sesión (5xx, red) o la frenó la aceptación legal: no es lo mismo que no tener sesión.
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const legalRef = useRef<SessionLegal | null | undefined>(undefined);
  legalRef.current = legal;

  const applySessionData = (data: SessionData, partial = false) => {
    setDeletedPending(
      data.status === "deleted_pending"
        ? { deletedAt: data.deleted_at ?? null, purgeAfter: data.purge_after ?? null, connectionsStayDisconnected: data.connections_will_stay_disconnected === true, membershipRevoked: data.membership_revoked === true }
        : null,
    );
    setEmail(data.email ?? null);
    setRole((data.role as Role) ?? null);
    setUserId(data.user_id ?? null);
    setFullName(
      data.full_name ?? data.user_full_name ?? data.name ?? null
    );
    setCompanyId(data.company_id ?? null);
    setCompanyName(data.company_name ?? null);
    setFundId(data.fund_id ?? null);
    setFundName(data.fund_name ?? null);
    setIsOwner(!!data.is_owner);
    // `partial` = la respuesta de refresh-session, que trae solo identidad y organización. Lo que NO trae no se borra (ADR-0044): antes,
    // renovar la sesión quitaba el permiso de crear la organización, el portfolio del fondo y la foto hasta recargar la página.
    if (!partial) {
      // La lista viva manda: ids y nombres salen de ella, así ninguna pantalla lee una copia vieja del token.
      const portfolio = portfolioFromSession(data);
      setPortfolioIds(portfolio.ids);
      setPortfolioNames(portfolio.names);
      setPortfolioCompanies(portfolio.companies);
      setAvatarUrl(data.avatar_url ?? null);
      setRoleTitle(data.role_title ?? null);
      setLinkedinUrl(data.linkedin_url ?? null);
      // Solo dos valores válidos; cualquier otra cosa (campo ausente, tipo raro) es "no puede crear": falla cerrada.
      const cc = data.onboarding?.can_create;
      setCanCreate(cc === "startup" || cc === "fund" ? cc : null);
      setFundLinksEnabled(typeof data.fund_links_enabled === "boolean" ? data.fund_links_enabled : data.fund_links_enabled === null ? null : undefined);
    } else if (data.company_id || data.fund_id) {
      setCanCreate(null); // ya tiene organización: no hay nada que crear
    }
    setUser({ id: data.company_id ?? data.email, email: data.email });
    const nextLegal = parseSessionLegal(data.legal);
    if (nextLegal !== undefined) setLegal(nextLegal);
    // get-session ya devuelve full_name. Este fallback a get-my-organization queda
    // como red de contención para sesiones emitidas antes de ese cambio de backend
    // (dura hasta que esa sesión se refresque o el usuario vuelva a loguearse).
    const hasOrg =
      (data.role === "user" && !!data.company_id) ||
      (data.role === "investor" && !!data.fund_id);
    const nameFromSession =
      data.full_name ?? data.user_full_name ?? data.name ?? null;
    if (!nameFromSession && hasOrg) {
      fetch(GET_MY_ORGANIZATION_URL, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: OrganizationSessionData | null) => {
          if (!d) return;
          const name =
            d.full_name ??
            d.user_full_name ??
            d.member_full_name ??
            d.user_name ??
            null;
          if (name) setFullName(name);
        })
        .catch(() => {
          // silencioso
        });
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Un corte breve de la API se reintenta solo antes de mostrar el aviso (ADR-0043).
        const res = await fetchSession(GET_SESSION_URL);
        if (cancelled) return;
        if (res.status === 200) {
          const data = await res.json();
          applySessionData(data);
        } else if (await isTemporaryFailure(res)) {
          // No es "sin sesión": mandar a ingresar haría un bucle (el enlace nuevo volvería a fallar igual). Se ofrece reintentar.
          if (!cancelled) setSessionUnavailable(true);
        } else {
          setUser(null);
          setRole(null);
          setEmail(null);
          setUserId(null);
          setFullName(null);
          setCompanyId(null);
          setCompanyName(null);
          setFundId(null);
          setFundName(null);
          setIsOwner(false);
          setPortfolioIds([]);
          setPortfolioNames([]);
          setAvatarUrl(null);
          setRoleTitle(null);
          setLinkedinUrl(null);
          setCanCreate(null);
          setFundLinksEnabled(undefined);
          setLegal(undefined);
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          setSessionUnavailable(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = async () => {
    try {
      await fetch(LOGOUT_URL, { method: "POST", credentials: "include" });
    } catch {
      // ignore network errors, still clear local state and redirect
    }
    // Credenciales de invitación y de unión: no sobreviven al cierre de sesión.
    clearInviteParams();
    forgetPendingMembership();
    // Nada de lo cacheado (perfiles de la otra organización incluidos) sobrevive al cierre de sesión.
    queryClient?.clear();
    resetReadOnly();
    setUser(null);
    setRole(null);
    setEmail(null);
    setUserId(null);
    setFullName(null);
    setCompanyId(null);
    setCompanyName(null);
    setFundId(null);
    setFundName(null);
    setIsOwner(false);
    setPortfolioIds([]);
    setPortfolioNames([]);
    setAvatarUrl(null);
    setRoleTitle(null);
    setLinkedinUrl(null);
    setCanCreate(null);
    setFundLinksEnabled(undefined);
    setLegal(undefined);
    resetAnalytics();
    window.location.assign("/login");
  };

  const refreshSession = async (): Promise<boolean> => {
    try {
      const res = await fetch(REFRESH_SESSION_URL, {
        method: "POST",
        credentials: "include",
      });
      if (res.status !== 200) return false;
      const refreshed = await res.json();
      // refresh-session renueva la cookie pero devuelve una vista corta. La vista completa (permiso de crear, portfolio vivo, foto, `legal`)
      // sale de get-session. Si esa lectura falla, se aplica la corta sin borrar lo que ya se sabía (ADR-0044).
      const full = await fetchSession(GET_SESSION_URL).catch(() => null);
      const view = full?.status === 200 ? await full.json().catch(() => null) : null;
      if (view) applySessionData(view);
      else applySessionData(refreshed, true);
      return true;
    } catch {
      return false;
    }
  };

  const reloadLegal = async (): Promise<boolean> => {
    try {
      const res = await fetch(GET_SESSION_URL, { credentials: "include" });
      if (res.status !== 200) return false;
      const next = parseSessionLegal(((await res.json()) as SessionData).legal);
      if (next === undefined || next === null) return false;
      setLegal(next);
      return true;
    } catch {
      return false;
    }
  };

  const applyLegalAcceptance = (pending: LegalPending[], marketingOptIn: boolean | null) =>
    setLegal((l) => (l ? { ...l, pending, marketing_opt_in: marketingOptIn } : l));

  return (
    <AuthContext.Provider
      value={{
        user,
        session: null,
        loading,
        role,
        email,
        user_id: userId,
        full_name: fullName,
        company_id: companyId,
        company_name: companyName,
        fund_id: fundId,
        fund_name: fundName,
        is_owner: isOwner,
        portfolio_company_ids: portfolioIds,
        portfolio_company_names: portfolioNames,
        portfolio_companies: portfolioCompanies,
        avatar_url: avatarUrl,
        role_title: roleTitle,
        linkedin_url: linkedinUrl,
        can_create: canCreate,
        fund_links_enabled: fundLinksEnabled,
        legal,
        deletedPending,
        sessionUnavailable,
        applyLegalAcceptance,
        reloadLegal,
        isAdmin: role === "admin",
        isOrgViewer: role === "investor",
        signOut,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/** Como `useAuth`, pero devuelve undefined fuera del proveedor (componentes que pueden montarse sin sesión, como el panel del Asistente en tests). */
export function useOptionalAuth() {
  return useContext(AuthContext);
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}

/**
 * D116: la sección "Enlaces para startups" y cualquier paso del onboarding que ofrezca un enlace para startups solo se muestran con
 * `fund_links_enabled === true`. `false` y `null` las ocultan; un backend viejo que no envía el campo (`undefined`) no rompe nada: se tolera y no se oculta.
 */
export function fundLinksVisible(value: boolean | null | undefined): boolean {
  return value === undefined || value === true;
}
