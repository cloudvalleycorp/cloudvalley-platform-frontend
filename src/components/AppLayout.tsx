import { WrongRoleContent } from "@/components/WrongRoleContent";
import { LoginRedirect } from "@/components/LoginRedirect";
import { ReactNode, useEffect, useState } from "react";
import { Navigate, useNavigate, useLocation, Link, matchPath } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/contexts/AuthContext";
import { CompleteProfileScreen } from "@/components/CompleteProfileScreen";
import { LogOut, Settings as SettingsIcon, Moon, Sun, Sparkles, Search, BadgeCheck, PanelLeft } from "lucide-react";
import { Button, CountBadge, IconButton } from "@/components/ds";
import shell from "./AppShell.module.css";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PlatformAgentPanel } from "@/components/ai/PlatformAgentPanel";
import { AssistantNoOrganizationPanel } from "@/components/ai/AssistantNoOrganizationPanel";
import type { PlatformAgentSurface, PlatformAgentMetricFields } from "@/lib/aiInsights";
import { FORMULA_SYNTAX } from "@/lib/formulaEngine";
import { toPeriodString } from "@/lib/metricPeriod";
import { GlobalSearch, useGlobalSearchShortcut } from "@/components/investor/GlobalSearch";
import { AssistantContextProvider } from "@/contexts/AssistantContext";
import { useStartup } from "@/hooks/useStartup";
import { ASSISTANT_PANEL_ID } from "@/hooks/useAssistantDocked";
import { useMemoryBadge } from "@/hooks/useMemoryBadge";
import { PlanAccessBanner } from "@/components/plan/PlanAccessBanner";
import { ReadOnlyNotice } from "@/components/plan/ReadOnlyNotice";
import { BrandName } from "@/components/brand/BrandName";

// Superficie por ruta portfolio-wide — todas comparten UNA sola
// conversación continua (ver key={assistantCompanyId ?? "portfolio"} más
// abajo, sin cambios respecto de antes del rediseño): navegar entre
// Overview/Portfolio/Reporting/Data Room/Tasks no reinicia el historial,
// solo cambia el surface que se manda en cada turno como pista de dónde
// está parado el investor. Company Workspace (/companies/:id) sigue
// teniendo su propio hilo por empresa, aparte.
const PORTFOLIO_WIDE_SURFACE_BY_PATH: { prefix: string; surface: PlatformAgentSurface }[] = [
  { prefix: "/overview", surface: "investor_overview" },
  { prefix: "/reporting", surface: "investor_reporting" },
  { prefix: "/data-room", surface: "investor_data_room" },
  { prefix: "/tasks", surface: "investor_tasks" },
];

function portfolioWideSurfaceForPath(pathname: string): PlatformAgentSurface {
  const match = PORTFOLIO_WIDE_SURFACE_BY_PATH.find((s) => pathname.startsWith(s.prefix));
  return match?.surface ?? "investor_portfolio";
}

// Mismo patrón que PORTFOLIO_WIDE_SURFACE_BY_PATH, del lado founder —
// refactor de Dashboard/Roadmap/Data Room (2026-09-04): el Asistente antes
// solo existía para role="investor", ahora también se habilita para
// role="user" (founder) en estas rutas, mismo componente y misma posición
// en el header.
//
// /metrics cubre también /metrics/:metricId (mismo componente Metrics.tsx
// para las dos rutas, ver App.tsx) — el prefijo alcanza. /reporting en
// cambio necesita match exacto: /reporting/:reportId es ReportEditor, una
// pantalla distinta con su propio panel del Asistente (surface "report_editor") cuyo
// contexto (reportId/período/métrica con el panel de info abierto) es demasiado
// específico del editor como para resolverlo solo por URL. Desde FND-28 el botón
// de ese panel también está en el header: ReportEditor pasa `onAssistantOpen` (ver
// más abajo) y este layout no monta su panel genérico ahí. Todo lo demás
// (Overview/Fuentes/Salud/Explorador de Metrics, y la lista de Reporting) usa el
// panel genérico del layout.
const FOUNDER_SURFACE_BY_PATH: { prefix: string; surface: PlatformAgentSurface; exact?: boolean }[] = [
  { prefix: "/roadmap", surface: "founder_roadmap" },
  { prefix: "/data-room", surface: "founder_data_room" },
  { prefix: "/metrics", surface: "metrics" },
  { prefix: "/reporting", surface: "reporting_list", exact: true },
];

function founderSurfaceForPath(pathname: string): PlatformAgentSurface {
  const match = FOUNDER_SURFACE_BY_PATH.find((s) => (s.exact ? pathname === s.prefix : pathname.startsWith(s.prefix)));
  return match?.surface ?? "founder_dashboard";
}

// Contrato 2026-09-06: el Asistente vive SOLO en el header, en un único lugar. Desde FND-28 el botón
// sale en toda página autenticada de startup, fondo y admin (antes el de la startup dependía de una
// lista de rutas y faltaba en Conexiones, Configuración, Cuenta, Tu plan y Fuentes). Las pantallas sin
// superficie propia usan la de respaldo del rol (founderSurfaceForPath, portfolioWideSurfaceForPath).
// Ojo: en la startup esa de respaldo es "founder_dashboard", que para el backend significa pantalla de
// dashboard con su plan de herramientas por defecto: el Asistente no recibe contexto de Conexiones,
// Configuración, Cuenta, Tu plan ni Fuentes, y responde como si estuviera en el Dashboard. La única página con panel propio es ReportEditor: pasa `onAssistantOpen` y el
// botón del header abre ese panel (con el reporte, el período y la métrica abierta) en vez del genérico.
// Un componente anidado sigue abriéndolo por AssistantContext (ver AssistantContext.tsx).

// Abre la barra lateral en pantallas chicas. Va dentro de SidebarProvider.
function MenuButton() {
  const { toggleSidebar } = useSidebar();
  return <IconButton variant="ghost" size="sm" label="Abrir menú" icon={<PanelLeft aria-hidden="true" />} onClick={toggleSidebar} />;
}

// Nombre de la startup o del fondo en la barra: texto, no un control (INV-45). Sin logo, solo el nombre; con logo, el
// logo a 24 px sin marco ni fondo; si la imagen falla al cargar, vuelve a solo el nombre.
function OrgName({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const [logoFailed, setLogoFailed] = useState(false);
  return (
    <span className="hidden sm:flex items-center gap-2 min-w-0" title={name}>
      {logoUrl && !logoFailed && (
        <img src={logoUrl} alt="" className="h-6 w-6 shrink-0 object-contain hidden md:block" onError={() => setLogoFailed(true)} />
      )}
      <span className="text-base font-medium text-text truncate min-w-0">{name}</span>
    </span>
  );
}

export function AppLayout({
  children,
  onAssistantOpen,
  assistantOpen: pageAssistantOpen,
  onAssistantClose,
}: {
  children: ReactNode;
  onAssistantOpen?: () => void;
  /** Solo con `onAssistantOpen`: si el panel propio de la página está abierto y cómo se cierra, para que el botón de la barra alterne. */
  assistantOpen?: boolean;
  onAssistantClose?: () => void;
}) {
  const {
    user,
    loading: authLoading,
    isOrgViewer,
    isAdmin,
    role,
    company_id,
    company_name,
    fund_id,
    fund_name,
    email,
    full_name,
    signOut,
    portfolio_company_ids,
    portfolio_company_names,
    avatar_url,
  } = useAuth();
  // Logo real de la startup en el header — solo existe para role="user"
  // (el fondo del investor todavía no tiene su propio logo, ver plan de
  // rediseño), useStartup ya no dispara si no aplica (enabled interno).
  const { startup } = useStartup();
  const orgLogoUrl = role === "user" ? startup?.logo_url ?? null : null;
  // Pendientes de memoria (flujo Memoria 3.7): con pendientes, Configuración lleva directo al bloque.
  const { count: pendingCount, label: pendingLabel } = useMemoryBadge();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user_id: promptUserId } = useAuth();
  // "Ahora no" se pide una sola vez: se recuerda por persona, así el nombre no vuelve a interrumpir cada sesión.
  const promptKey = promptUserId ? `cv_profile_prompt_dismissed:${promptUserId}` : null;
  const [profilePromptDismissed, setProfilePromptDismissedState] = useState(false);
  const promptDismissed =
    profilePromptDismissed ||
    (() => {
      try {
        return !!promptKey && localStorage.getItem(promptKey) === "1";
      } catch {
        return false;
      }
    })();
  const setProfilePromptDismissed = (v: boolean) => {
    setProfilePromptDismissedState(v);
    try {
      if (v && promptKey) localStorage.setItem(promptKey, "1");
    } catch {
      // se pide de nuevo en la próxima sesión
    }
  };
  const { resolvedTheme, setTheme } = useTheme();
  const [mountedTheme, setMountedTheme] = useState(false);
  // Global, no por-página — pero el contexto que le manda al agente SÍ
  // depende de dónde se lo abre: parado en el detalle de una company puntual
  // (/companies/:id) le manda esa company (surface investor_company); en
  // cualquier otra pantalla portfolio-wide de investor (Overview, Portfolio,
  // Reporting, Data Room, Tasks, Requisitos, Conexiones) es cross-company
  // (una de las surfaces de PORTFOLIO_WIDE_SURFACE_BY_PATH, companyId null).
  // Resuelto por URL, no por props del children — así no hay que enchufar
  // el botón pantalla por pantalla.
  const [assistantOpen, setAssistantOpen] = useState(false);
  // Draft de una métrica en edición sin guardar (MetricPropertyPanel.tsx,
  // vía AssistantContext) — se pasa al panel del header mientras dura esa
  // apertura puntual, se limpia al cerrar para no filtrarse a la próxima.
  const [assistantMetricFields, setAssistantMetricFields] = useState<PlatformAgentMetricFields | undefined>(undefined);
  // Métrica elegida en una ficha que no está en la URL: llega al agente por uiContext y se limpia al cerrar.
  const [assistantSelectedMetricId, setAssistantSelectedMetricId] = useState<string | undefined>(undefined);
  // La métrica elegida pertenece a la pantalla donde se eligió: al cambiar de ruta se olvida (cambiar solo ?month= o ?category= no cuenta).
  useEffect(() => {
    setAssistantSelectedMetricId(undefined);
  }, [location.pathname]);
  // El borrador de una métrica (metricFields) se olvida al pasar a OTRA métrica (/metrics/:id con un id distinto).
  // No se limpia en todo cambio de ruta: el panel navega a /metrics al preguntar y borraría lo recién enviado.
  const routeMetricId = matchPath("/metrics/:metricId", location.pathname)?.params.metricId;
  useEffect(() => {
    if (!routeMetricId) return;
    setAssistantMetricFields((current) => (current && current.metric_id !== routeMetricId ? undefined : current));
  }, [routeMetricId]);
  const companyDetailMatch = matchPath("/companies/:companyId", location.pathname);
  // Founder en /metrics/:metricId (Metrics.tsx, surface "metrics" desde
  // 2026-09-06) — mismo criterio que companyDetailMatch: resuelto por URL,
  // no por props, así Metrics.tsx no necesita mantener su propio panel solo
  // para poder mandar qué métrica está abierta.
  const metricDetailMatch = matchPath("/metrics/:metricId", location.pathname);
  const assistantCompanyId =
    role === "user" ? company_id ?? null : companyDetailMatch?.params.companyId ?? null;
  const assistantSurface: PlatformAgentSurface =
    role === "admin"
      ? "admin_dashboard"
      : role === "user"
        ? founderSurfaceForPath(location.pathname)
        : assistantCompanyId
          ? "investor_company"
          : portfolioWideSurfaceForPath(location.pathname);
  // El del header es EL único Asistente del investor en toda la app, y desde
  // 2026-09-06 también el único botón del founder (en ReportEditor el botón
  // es este mismo, pero abre el panel propio del editor vía `onAssistantOpen`,
  // ver más abajo) — cubre toda página autenticada. Admin se suma
  // 2026-09-21 (Fase 11 del plan de Admin, backend confirmado Bloque 6) —
  // una sola superficie ("admin_dashboard") en todas sus pantallas, sin
  // company_id (domain:"admin" lo maneja usePlatformAgent.ts).
  const showHeaderAssistant = role === "investor" || role === "admin" || role === "user";
  // Página con su propio panel del Asistente (ReportEditor): el botón del header lo abre y no se monta el genérico.
  // OJO: con `onAssistantOpen` se descarta `opts.metricFields` de openAssistant (el borrador de métrica de MetricPropertyPanel).
  // Hoy ningún componente del editor lo usa; si alguien anida MetricPropertyPanel en ReportEditor, ese borrador se pierde.
  const pageOwnsAssistantPanel = !!onAssistantOpen;
  // D106: el plan y los créditos son de la startup o del fondo, no de la persona. Sin organización no hay
  // "Tu plan" ni Asistente con datos: el panel explica y ofrece las salidas, sin pedir nada al backend.
  const noOrganization = (role === "user" && !company_id) || (role === "investor" && !fund_id);
  const hasPlanEntry = (role === "user" || role === "investor") && !noOrganization;

  // Global Search (⌘K) — investor, founder y (desde 2026-09-21, Fase 7 del
  // plan de Admin) admin. MVP client-side, ver GlobalSearch.tsx — con 0
  // companies de portfolio (caso founder) degrada bien: solo indexa los
  // atajos de navegación fijos, sin sección de empresas. Admin pide sus
  // propias listas perezosamente adentro de GlobalSearch (no hay fetch de
  // companies/users/funds acá arriba para ese rol).
  const [searchOpen, setSearchOpen] = useState(false);
  useGlobalSearchShortcut(role === "investor" || role === "user" || role === "admin" ? setSearchOpen : () => {});
  const searchCompanies = (portfolio_company_ids ?? []).map((id, i) => ({
    id,
    name: portfolio_company_names?.[i] ?? "Sin dato",
  }));

  useEffect(() => {
    setMountedTheme(true);
  }, []);

  // Un fondo en una pantalla de startup no se redirige en silencio: se explica (regla 8).
  const allowedForOrgViewer =
    location.pathname.startsWith("/overview") ||
    location.pathname.startsWith("/portfolio") ||
    location.pathname.startsWith("/companies") ||
    location.pathname.startsWith("/reporting") ||
    location.pathname.startsWith("/data-room") ||
    location.pathname.startsWith("/tasks") ||
    location.pathname === "/account" ||
    location.pathname === "/settings" ||
    ["/settings/memoria", "/settings/conexiones-ia"].includes(location.pathname) || // rutas propias de Memoria y Conexiones de IA: el fondo también las usa
    location.pathname === "/conexiones" ||
    location.pathname === "/requisitos" ||
    location.pathname === "/plan" || // D101: el fondo también tiene "Tu plan"
    location.pathname === "/analiticas"; // ruta vieja, redirige sola (ver App.tsx)
  const blockedForOrgViewer = !authLoading && !!user && isOrgViewer && !allowedForOrgViewer;

  if (authLoading) {
    return <LoadingState variant="fullScreen" />;
  }

  if (!user) {
    return <LoginRedirect />;
  }

  // Alguien que se sumó vía invitación (accept-invite no pide nombre, ver
  // CodeInvite) todavía no tiene full_name — antes de mostrarle el resto de
  // la plataforma, pedírselo con la misma estética que el onboarding de
  // autoservicio, no un popup.
  if (!full_name?.trim() && !promptDismissed) {
    return <CompleteProfileScreen onSkip={() => setProfilePromptDismissed(true)} />;
  }

  const orgLabel = role === "user" ? company_name : role === "investor" ? fund_name : null;
  const displayName = full_name?.trim() || email || "Mi cuenta";

  return (
    <AssistantContextProvider
      value={{
        openAssistant: (opts) => {
          if (onAssistantOpen) {
            onAssistantOpen();
            return;
          }
          setAssistantMetricFields(opts?.metricFields);
          setAssistantSelectedMetricId(opts?.selectedMetricId);
          setAssistantOpen(true);
        },
      }}
    >
    <SidebarProvider>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-btn focus:bg-btn-primary-bg focus:text-btn-primary-text focus:text-base"
      >
        Saltar al contenido
      </a>
      <div className="app-shell min-h-screen flex w-full bg-bg text-text">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-40 overflow-hidden flex items-center justify-between gap-3 border-b border-border bg-bg px-4 sm:px-8 h-header">
            <div className="flex min-h-btn-lg items-center gap-3 min-w-0">
              <div className="md:hidden">
                <MenuButton />
              </div>
              <Link to="/" aria-label="CloudValley" className="hit-target ml-1 md:hidden inline-flex items-center gap-2 text-md font-medium text-text shrink-0">
                <img src="/logo.svg" alt="" className="h-6 w-6 shrink-0" />
                <BrandName title className="hidden sm:inline-block text-lg" />
              </Link>
              {orgLabel && <OrgName key={orgLogoUrl ?? ""} name={orgLabel} logoUrl={orgLogoUrl} />}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {role === "user" && <ReadOnlyNotice />}

              {(role === "investor" || role === "user" || role === "admin") && (
                <Button variant="ghost" size="sm" onClick={() => setSearchOpen(true)} aria-label="Buscar (Ctrl/Cmd K)" icon={<Search aria-hidden="true" />}>
                  <span className="hidden sm:inline">Buscar</span>
                </Button>
              )}
              {showHeaderAssistant && (
                <Button
                  size="sm"
                  onClick={() => {
                    // Con la barra quieta el botón queda encima del panel: alterna abrir y cerrar.
                    if (onAssistantOpen) {
                      if (pageAssistantOpen && onAssistantClose) onAssistantClose();
                      else onAssistantOpen();
                    } else {
                      setAssistantSelectedMetricId(undefined);
                      setAssistantMetricFields(undefined);
                      setAssistantOpen((o) => !o);
                    }
                  }}
                  aria-label="Asistente"
                  aria-expanded={onAssistantOpen ? !!pageAssistantOpen : assistantOpen}
                  aria-controls={ASSISTANT_PANEL_ID}
                  icon={<Sparkles aria-hidden="true" />}
                >
                  <span className="hidden sm:inline">Asistente</span>
                </Button>
              )}
              {/* "Tu plan" (D90, D101): startup y fondo, dueño y miembro. El admin no la tiene. */}
              {hasPlanEntry && (
                <div className="hidden md:block">
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/plan">Tu plan</Link>
                  </Button>
                </div>
              )}
              <IconButton
                variant="ghost"
                size="sm"
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                label={mountedTheme && resolvedTheme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
                icon={mountedTheme && resolvedTheme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" aria-label={pendingCount > 0 ? `${displayName}, ${pendingLabel}` : undefined}>
                    {/* La insignia va en un hermano del Avatar: el Avatar recorta lo que se sale de él. */}
                    <span className="relative inline-flex self-start">
                      <Avatar className="h-6 w-6">
                        <AvatarImage src={avatar_url ?? undefined} alt="" />
                        <AvatarFallback className="text-xs font-medium">
                          {displayName.trim().slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <CountBadge count={pendingCount} label={pendingLabel} placement="corner" />
                    </span>
                    <span className={`hidden md:inline-block truncate ${shell.userName}`}>{displayName}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className={shell.userMenu}>
                  <DropdownMenuLabel className="flex items-center gap-2">
                    <Avatar className="h-8 w-8 shrink-0">
                      <AvatarImage src={avatar_url ?? undefined} alt="" />
                      <AvatarFallback className="text-xs font-medium">
                        {displayName.trim().slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex flex-col gap-1">
                      <span className="truncate text-base font-normal">{displayName}</span>
                      {full_name && email && (
                        <span className="truncate text-xs font-normal text-text-secondary">{email}</span>
                      )}
                    </span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {hasPlanEntry && (
                    <DropdownMenuItem onClick={() => navigate("/plan")} className="min-h-control-touch md:hidden">
                      <BadgeCheck size={14} strokeWidth={1.5} className="mr-2" />
                      Tu plan
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onClick={() => navigate(pendingCount > 0 ? "/settings/memoria" : "/settings")}
                    aria-label={pendingCount > 0 ? `Configuración, ${pendingLabel}` : undefined}
                  >
                    <SettingsIcon size={14} strokeWidth={1.5} className="mr-2" />
                    Configuración
                    <CountBadge count={pendingCount} label={pendingLabel} className="ml-auto" />
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={signOut}>
                    <LogOut size={14} strokeWidth={1.5} className="mr-2" />
                    Cerrar sesión
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          {/* Lo que va debajo de la barra: con el Asistente abierto se angosta (INV-36); la barra queda quieta y a todo el ancho. */}
          <div className="app-shell-body flex-1 flex flex-col min-w-0">
            <PlanAccessBanner />
            <main id="main-content" tabIndex={-1} className="flex-1 overflow-auto focus:outline-none">{blockedForOrgViewer ? <WrongRoleContent area={location.pathname.startsWith("/admin") ? "admin" : "startup"} /> : children}</main>
          </div>
        </div>
      </div>

      {(role === "investor" || role === "user" || role === "admin") && (
        <GlobalSearch
          open={searchOpen}
          onOpenChange={setSearchOpen}
          companies={searchCompanies}
          role={role}
          companyId={company_id}
        />
      )}

      {showHeaderAssistant && !pageOwnsAssistantPanel && noOrganization && (role === "user" || role === "investor") && (
        <AssistantNoOrganizationPanel open={assistantOpen} onOpenChange={setAssistantOpen} role={role} />
      )}
      {showHeaderAssistant && !pageOwnsAssistantPanel && !noOrganization && (
        <PlatformAgentPanel
          key={assistantCompanyId ?? "portfolio"}
          open={assistantOpen}
          onOpenChange={(o) => {
            setAssistantOpen(o);
            // Un metricFields de un draft puntual (MetricPropertyPanel.tsx)
            // no debe sobrevivir a este cierre — la próxima apertura, desde
            // donde sea, arranca limpia.
            if (!o) {
              setAssistantMetricFields(undefined);
              setAssistantSelectedMetricId(undefined);
            }
          }}
          companyId={assistantCompanyId}
          surface={assistantSurface}
          metricFields={assistantMetricFields}
          uiContext={{
            // Solo se resuelve para founder en /metrics/:metricId — el resto
            // de las superficies (incluida investor) no lo necesitaban antes
            // y siguen sin necesitarlo.
            selectedMetricId: role === "user" ? (metricDetailMatch?.params.metricId ?? assistantSelectedMetricId ?? null) : null,
            selectedCategoryId: null,
            selectedReportId: null,
            // "Ahora mismo" siempre — mismo valor que mandaban los paneles
            // propios de Metrics.tsx/Reporting.tsx (ninguno rastreaba período
            // navegado, ni siquiera Explorador pese a tener su propio
            // año/mes en pantalla), así que no se pierde precisión real acá.
            currentPeriodId: toPeriodString(new Date().getMonth() + 1, new Date().getFullYear()),
            // Confirmado por backend: el agente resuelve comparaciones de
            // portfolio incluso en investor_company sin mandar nada
            // distinto acá — no hace falta poblar estos campos solo para
            // habilitar esa pregunta.
            selectedCompanyIds: null,
            selectedMetricIds: null,
            selectedRange: null,
            selectedSegmentId: null,
          }}
          // Antes solo lo mandaban los PlatformAgentPanel propios de cada
          // página (retirados de Metrics.tsx/Reporting.tsx/
          // MetricPropertyPanel.tsx, ver comentario de
          // FOUNDER_SURFACE_BY_PATH; ReportEditor.tsx conserva su panel pero
          // lo abre el botón de este header) — el del header lo manda siempre ahora: es
          // inofensivo en superficies que no lo usan.
          formulaSyntax={FORMULA_SYNTAX}
          // Mismo motivo: los paneles propios recargaban solo sus datos
          // locales (financial.reload/reloadSources/loadReports) al
          // escribir. El del header no tiene esas funciones de cada página
          // — invalida todo lo cacheado por React Query en su lugar, que
          // logra el mismo resultado (la pantalla activa vuelve a pedir sus
          // datos) sin acoplar este layout al estado interno de cada una.
          onAgentWrote={() => queryClient.invalidateQueries()}
        />
      )}
    </SidebarProvider>
    </AssistantContextProvider>
  );
}
