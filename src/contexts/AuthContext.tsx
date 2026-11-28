import { resetAnalytics } from "@/lib/analytics";
import { parseSessionLegal, type LegalPending, type SessionLegal } from "@/lib/legal";
import { clearInviteParams } from "@/hooks/useInviteParams";
import { forgetPendingMembership } from "@/lib/membership";
import { createContext, useContext, useRef, useEffect, useState, ReactNode } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { API_BASE_URL } from "@/lib/apiConfig";
import { resetReadOnly } from "@/lib/readOnly";

export const GET_SESSION_URL = `${API_BASE_URL}/get-session`;
export const REFRESH_SESSION_URL = `${API_BASE_URL}/refresh-session`;
export const LOGOUT_URL = `${API_BASE_URL}/logout`;
export const REQUEST_MAGIC_LINK_URL = `${API_BASE_URL}/request-magic-link`;
const GET_MY_ORGANIZATION_URL = `${API_BASE_URL}/get-my-organization`;

export type Role = "admin" | "user" | "investor";
export type CanCreate = "startup" | "fund" | null;

// Minimal shape kept for backwards-compat with existing pages that read user.id / user.email.
// `id` is set to `company_id` when available (else email) so TS keeps compiling; data queries
// that still rely on Supabase auth.uid() are marked with TODOs to migrate later.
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
};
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
  const legalRef = useRef<SessionLegal | null | undefined>(undefined);
  legalRef.current = legal;

  const applySessionData = (data: SessionData) => {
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
    setPortfolioIds(Array.isArray(data.portfolio_company_ids) ? data.portfolio_company_ids : []);
    setPortfolioNames(Array.isArray(data.portfolio_company_names) ? data.portfolio_company_names : []);
    setPortfolioCompanies(Array.isArray(data.portfolio_companies) ? data.portfolio_companies : []);
    setAvatarUrl(data.avatar_url ?? null);
    setRoleTitle(data.role_title ?? null);
    setLinkedinUrl(data.linkedin_url ?? null);
    // Solo dos valores válidos; cualquier otra cosa (campo ausente, tipo raro) es "no puede crear": falla cerrada.
    const cc = data.onboarding?.can_create;
    setCanCreate(cc === "startup" || cc === "fund" ? cc : null);
    setFundLinksEnabled(typeof data.fund_links_enabled === "boolean" ? data.fund_links_enabled : data.fund_links_enabled === null ? null : undefined);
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
        const res = await fetch(GET_SESSION_URL, { credentials: "include" });
        if (cancelled) return;
        if (res.status === 200) {
          const data = await res.json();
          applySessionData(data);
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
        if (!cancelled) setUser(null);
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
      const data = await res.json();
      applySessionData(data);
      // Crear una organización o recibir su titularidad puede dejar un documento pendiente, y refresh-session no trae `legal`.
      if (legalRef.current && legalRef.current.mode !== "off") await reloadLegal();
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
