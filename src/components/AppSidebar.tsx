import {
  LayoutDashboard,
  Map,
  BarChart3,
  FolderOpen,
  Shield,
  Network,
  Building2,
  Users,
  DollarSign,
  FileBarChart,
  Compass,
  ListTodo,
  SlidersHorizontal,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { IconButton, NavItem, NavList } from "@/components/ds";
import shell from "./AppShell.module.css";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Settings as SettingsIcon, LogOut } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useStartup } from "@/hooks/useStartup";
import { StageBadge } from "./StageBadge";
import { cn } from "@/lib/utils";
import { parseMetricsTab, metricsTabUrl, type MetricsTab } from "@/lib/metricsNavigation";
import { useHasSheetConnections } from "@/hooks/useHasSheetConnections";
import { SHEETS_VISIBLE } from "@/lib/features";
import { BrandName } from "@/components/brand/BrandName";

// Pie del sidebar (avatar + nombre + rol), mismo dato que ya arma el menú
// del topbar en AppLayout.tsx — acá es un atajo más corto (sin nombre de
// pantalla completo) para que la identidad de quien está logueado también
// quede fija en la nav, como en el mockup aprobado ("sidebar-foot").
function SidebarUserFooter() {
  const { full_name, email, avatar_url, role_title, role, fund_name, signOut } = useAuth();
  const navigate = useNavigate();
  const displayName = full_name?.trim() || email || "Mi cuenta";
  const subLabel =
    role_title?.trim() ||
    (role === "investor" ? fund_name ?? "Inversor" : role === "admin" ? "Admin" : "Founder");
  return (
    <SidebarFooter className="border-t border-border p-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="hit-target flex items-center gap-2 w-full rounded-btn p-2 text-left text-text hover:bg-border">
            <Avatar className="h-8 w-8 shrink-0">
              <AvatarImage src={avatar_url ?? undefined} alt="" />
              <AvatarFallback className="text-xs font-semibold">
                {displayName.trim().slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium truncate">{displayName}</span>
              <span className="block text-xs text-text-secondary truncate">{subLabel}</span>
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className={shell.userMenu}>
          <DropdownMenuItem onClick={() => navigate("/settings")}>
            <SettingsIcon size={14} strokeWidth={1.5} className="mr-2" />
            Configuración
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={signOut}>
            <LogOut size={14} strokeWidth={1.5} className="mr-2" />
            Cerrar sesión
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarFooter>
  );
}

// `end: false` para las secciones que tienen sub-rutas propias (/metrics/:id,
// /reporting/:id, /portfolio/:id) — si no, el ítem solo se marca activo en la
// URL exacta y se apaga apenas entrás al detalle de una métrica, un reporte o
// una empresa del portfolio.
const items = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard, end: true },
  { title: "Roadmap", url: "/roadmap", icon: Map, end: true },
  { title: "Reporting", url: "/reporting", icon: FileBarChart, end: false },
  { title: "Data Room", url: "/data-room", icon: FolderOpen, end: true },
  { title: "Conexiones", url: "/conexiones", icon: Network, end: true },
];

// Sub-ítems de un grupo: el NavItem del catálogo, sangrado y sin ícono. El activo se calcula acá y se usa Link:
// NavLink marcaría como actuales todas las pestañas que comparten la ruta.
function SubNav({ items }: { items: { to: string; label: string; active: boolean }[] }) {
  // La sangría va en el contenedor: NavList fija su propio margen y relleno.
  return (
    <div className="mt-1 pl-8">
      <NavList>
        {items.map((item) => (
          <li key={item.to}>
            <NavItem asChild active={item.active}>
              <Link to={item.to}>
                <span className="truncate">{item.label}</span>
              </Link>
            </NavItem>
          </li>
        ))}
      </NavList>
    </div>
  );
}

const METRICS_SUB_ITEMS: { tab: MetricsTab; label: string }[] = [
  { tab: "overview", label: "Overview" },
  { tab: "sources", label: "Fuentes de datos" },
  { tab: "health", label: "Salud de datos" },
  { tab: "explorer", label: "Explorador" },
];

// /metrics/:metricId no lleva ?tab= (fuerza Explorador desde Metrics.tsx) —
// se resuelve acá también para que el sub-ítem correcto quede resaltado.
// /growth-tracker/sheets es la pantalla de gestión detrás de "Fuentes de
// datos" (ver GrowthTrackerSheets.tsx) — mismo criterio.
function currentMetricsTab(pathname: string, search: string): MetricsTab | null {
  if (pathname.startsWith("/growth-tracker/sheets")) return "sources";
  if (pathname === "/metrics") return parseMetricsTab(new URLSearchParams(search));
  if (pathname.startsWith("/metrics/")) return "explorer";
  return null;
}

// Grupo colapsable en vez de un ítem plano — antes "Fuentes de datos" (el
// flujo de Sheets/Excel) no tenía ninguna entrada de nav, solo se llegaba
// por deep link. Collapsible con sub-lista de NavItem.
function MetricsNavGroup() {
  const { pathname, search } = useLocation();
  const { company_id, is_owner } = useAuth();
  // "Fuentes de datos" y "Salud de datos" solo existen para quien tiene planillas conectadas (y las lista el dueño).
  const { hasSheets } = useHasSheetConnections(company_id, !!is_owner && SHEETS_VISIBLE);
  const subItems = METRICS_SUB_ITEMS.filter((item) => (SHEETS_VISIBLE && hasSheets) || (item.tab !== "sources" && item.tab !== "health"));
  const activeTab = currentMetricsTab(pathname, search);
  const inMetricsArea = activeTab !== null;
  const [open, setOpen] = useState(inMetricsArea);
  useEffect(() => {
    if (inMetricsArea) setOpen(true);
  }, [inMetricsArea]);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <NavItem asChild active={inMetricsArea && !open} icon={<BarChart3 aria-hidden="true" />}>
            <button type="button" className="w-full">
              <span className="flex-1 truncate text-left">Métricas</span>
              <ChevronDown aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />
            </button>
          </NavItem>
        </CollapsibleTrigger>
      </SidebarMenuItem>
      <CollapsibleContent>
        <SubNav items={subItems.map((item) => ({ to: metricsTabUrl(item.tab), label: item.label, active: activeTab === item.tab }))} />
      </CollapsibleContent>
    </Collapsible>
  );
}

// Grupo colapsable Portfolio (investor) — Catálogo/Comparar, reemplaza al
// toggle inline que tenía InvestorPortfolio.tsx (no escalaba: con muchas
// empresas era un solo switch perdido arriba a la derecha). El sub-ítem
// Comparar se oculta con menos de 2 empresas conectadas — comparar una
// empresa contra sí misma no aporta nada.
// Comparar vuelve al menú del fondo por decisión expresa del dueño (2026-12-09, PA-23, ADR-0074).
export const SHOW_COMPARE_NAV = true;
// Fuera del MVP por decisión del dueño: "Segmentos" no se ofrece en el menú del fondo.
// La ruta (/requisitos?tab=segments) y el código se conservan; para volver a mostrarlo, poné true.
export const SHOW_OUT_OF_MVP_INVESTOR_NAV = false;

function PortfolioNavGroup() {
  const { pathname, search } = useLocation();
  const { portfolio_company_ids } = useAuth();
  const inPortfolioArea = pathname === "/portfolio";
  const isCompare = new URLSearchParams(search).get("mode") === "compare";
  const [open, setOpen] = useState(inPortfolioArea);
  useEffect(() => {
    if (inPortfolioArea) setOpen(true);
  }, [inPortfolioArea]);
  const canCompare = (portfolio_company_ids?.length ?? 0) >= 2;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <SidebarMenuItem>
        {/* Label y flecha son dos targets de click distintos — el label
            navega de verdad (a Catálogo) además de expandir, la flecha solo
            pliega/despliega. Antes ambos estaban pegados al mismo botón:
            clickear "Portfolio" solo abría la sub-lista en el propio
            sidebar en vez de mostrar contenido al medio, mismo problema
            encontrado y corregido en el mockup. */}
        <div className="flex items-center gap-1">
          <NavItem asChild active={inPortfolioArea && !open} icon={<Building2 aria-hidden="true" />} className="flex-1 min-w-0">
            <Link to="/portfolio">
              <span className="flex-1 truncate">Portfolio</span>
            </Link>
          </NavItem>
          <CollapsibleTrigger asChild>
            <IconButton
              variant="ghost"
              size="sm"
              label={open ? "Colapsar Portfolio" : "Expandir Portfolio"}
              icon={<ChevronDown aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />}
            />
          </CollapsibleTrigger>
        </div>
      </SidebarMenuItem>
      <CollapsibleContent>
        <SubNav
          items={[
            { to: "/portfolio", label: "Catálogo", active: inPortfolioArea && !isCompare },
            ...(SHOW_COMPARE_NAV && canCompare ? [{ to: "/portfolio?mode=compare", label: "Comparar", active: inPortfolioArea && isCompare }] : []),
          ]}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

// Grupo colapsable Gestión (investor) — Métricas/Segmentos. Antes era un
// ítem plano hacia /requisitos con las dos secciones apiladas en una sola
// pantalla sin buscador — con muchos requisitos o segmentos reales deja de
// ser usable, ver plan de rediseño investor.
function GestionNavGroup() {
  const { pathname, search } = useLocation();
  const inGestionArea = pathname === "/requisitos";
  const isSegments = new URLSearchParams(search).get("tab") === "segments";
  const [open, setOpen] = useState(inGestionArea);
  useEffect(() => {
    if (inGestionArea) setOpen(true);
  }, [inGestionArea]);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <SidebarMenuItem>
        {/* Mismo fix que PortfolioNavGroup: label navega (a Métricas) +
            expande, la flecha es un target de click aparte que solo
            pliega/despliega. */}
        <div className="flex items-center gap-1">
          <NavItem asChild active={inGestionArea && !open} icon={<SlidersHorizontal aria-hidden="true" />} className="flex-1 min-w-0">
            <Link to="/requisitos">
              <span className="flex-1 truncate">Gestión</span>
            </Link>
          </NavItem>
          <CollapsibleTrigger asChild>
            <IconButton
              variant="ghost"
              size="sm"
              label={open ? "Colapsar Gestión" : "Expandir Gestión"}
              icon={<ChevronDown aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />}
            />
          </CollapsibleTrigger>
        </div>
      </SidebarMenuItem>
      <CollapsibleContent>
        <SubNav
          items={[
            { to: "/requisitos", label: "Métricas", active: inGestionArea && !isSegments },
            ...(SHOW_OUT_OF_MVP_INVESTOR_NAV ? [{ to: "/requisitos?tab=segments", label: "Segmentos", active: inGestionArea && isSegments }] : []),
          ]}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

// Grupo colapsable Gestión (admin) — Empresas/Usuarios/Fondos. Reemplaza los
// 3 ítems planos que tenía la rama admin del sidebar hasta el rediseño
// 2026-09-21 (Fase 2 del plan de Admin) — sin destino propio (a diferencia
// de PortfolioNavGroup/GestionNavGroup de investor), así que el botón entero
// es el CollapsibleTrigger, mismo patrón que MetricsNavGroup.
function AdminGestionNavGroup() {
  const { pathname } = useLocation();
  const inGestionArea =
    pathname.startsWith("/admin/companies") ||
    pathname.startsWith("/admin/startup") ||
    pathname.startsWith("/admin/users") ||
    pathname.startsWith("/admin/funds") ||
    pathname.startsWith("/admin/connections");
  const [open, setOpen] = useState(inGestionArea);
  useEffect(() => {
    if (inGestionArea) setOpen(true);
  }, [inGestionArea]);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <NavItem asChild active={inGestionArea && !open} icon={<Users aria-hidden="true" />}>
            <button type="button" className="w-full">
              <span className="flex-1 truncate text-left">Gestión</span>
              <ChevronDown aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />
            </button>
          </NavItem>
        </CollapsibleTrigger>
      </SidebarMenuItem>
      <CollapsibleContent>
        <SubNav
          items={[
            { to: "/admin/companies", label: "Startups", active: pathname.startsWith("/admin/companies") || pathname.startsWith("/admin/startup") },
            { to: "/admin/users", label: "Usuarios", active: pathname.startsWith("/admin/users") },
            { to: "/admin/funds", label: "Fondos", active: pathname.startsWith("/admin/funds") },
            { to: "/admin/connections", label: "Conexiones", active: pathname.startsWith("/admin/connections") },
          ]}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

// Grupo colapsable Datos (admin) — Datos financieros/Planes y datos. Mismo
// criterio que AdminGestionNavGroup.
function AdminDatosNavGroup() {
  const { pathname } = useLocation();
  const inDatosArea = pathname.startsWith("/admin/financial-data") || pathname.startsWith("/admin/plans") || pathname.startsWith("/admin/roadmap");
  const [open, setOpen] = useState(inDatosArea);
  useEffect(() => {
    if (inDatosArea) setOpen(true);
  }, [inDatosArea]);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <NavItem asChild active={inDatosArea && !open} icon={<DollarSign aria-hidden="true" />}>
            <button type="button" className="w-full">
              <span className="flex-1 truncate text-left">Datos</span>
              <ChevronDown aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />
            </button>
          </NavItem>
        </CollapsibleTrigger>
      </SidebarMenuItem>
      <CollapsibleContent>
        <SubNav
          items={[
            { to: "/admin/financial-data", label: "Planes y datos", active: pathname.startsWith("/admin/financial-data") },
            { to: "/admin/plans", label: "Planes y cobros", active: pathname.startsWith("/admin/plans") },
          ]}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}

function isNavActive(pathname: string, url: string, end: boolean) {
  return end ? pathname === url : pathname === url || pathname.startsWith(`${url}/`);
}

// Ítem plano de la barra: NavItem del catálogo sobre un Link; el activo lleva aria-current="page".
function SectionNavItem({ to, end, icon: Icon, label }: { to: string; end: boolean; icon: LucideIcon; label: string }) {
  const { pathname } = useLocation();
  const active = isNavActive(pathname, to, end);
  return (
    <SidebarMenuItem>
      <NavItem asChild active={active} icon={<Icon aria-hidden="true" />}>
        <Link to={to}>
          <span className="truncate">{label}</span>
        </Link>
      </NavItem>
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
  const { isAdmin, isOrgViewer } = useAuth();
  const { startup } = useStartup();

  if (isOrgViewer) {
    return (
      <Sidebar>
        <SidebarHeader className="border-b border-border p-5">
          <Link to="/" className="inline-flex items-center gap-2 text-md font-medium text-text">
            <img src="/logo.svg" alt="" className="h-6 w-6 shrink-0" />
            <BrandName title className="text-lg" />
          </Link>
        </SidebarHeader>
        <SidebarContent className="px-3 py-4">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {/* Rediseño Investor 2026-09: Portfolio y Gestión pasan a
                    grupos colapsables con sub-ítems propios (Catálogo/
                    Comparar, Métricas/Segmentos) en vez de ítems planos o
                    toggles inline — no escalaban con muchas startups o
                    requisitos reales. Gestión vuelve a tener lugar fijo aquí
                    (antes solo se llegaba desde un link dentro de Portfolio). */}
                <SectionNavItem to="/overview" end icon={Compass} label="Overview" />
                <PortfolioNavGroup />
                <SectionNavItem to="/reporting" end={false} icon={FileBarChart} label="Reporting" />
                <SectionNavItem to="/data-room" end icon={FolderOpen} label="Data Room" />
                <SectionNavItem to="/tasks" end icon={ListTodo} label="Tasks" />
                <GestionNavGroup />
                <SectionNavItem to="/conexiones" end icon={Network} label="Conexiones" />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarUserFooter />
      </Sidebar>
    );
  }

  // Bug real (auditado 2026-09-21): antes admin no tenía rama propia acá y
  // caía en el fallback de founder de abajo, viendo Dashboard/Roadmap/
  // Métricas/Reporting/Data Room además de los 6 ítems de admin — todas esas
  // pantallas de founder renderizan vacías/rotas para admin (sin company_id,
  // sin ningún guard propio en Dashboard.tsx/Roadmap.tsx/Metrics.tsx). Ahora
  // admin tiene su propia rama, sin nada de founder.
  if (isAdmin) {
    return (
      <Sidebar>
        <SidebarHeader className="border-b border-border p-5">
          <Link to="/" className="inline-flex items-center gap-2 text-md font-medium text-text">
            <img src="/logo.svg" alt="" className="h-6 w-6 shrink-0" />
            <BrandName title className="text-lg" />
          </Link>
        </SidebarHeader>
        <SidebarContent className="px-3 py-4">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {/* Rediseño Admin 2026-09-21 (Fase 2): antes 6 ítems planos,
                    ahora agrupados por concepto igual que Investor
                    (Portfolio/Gestión) — "Ecosistema" (dashboard) suelto
                    arriba, "Gestión" (startups/usuarios/fondos) y "Datos"
                    (financieros/roadmap) como grupos colapsables. Conexiones
                    se suma al grupo Gestión recién cuando esa página exista
                    (Fase 4, bloqueada por backend). */}
                <SectionNavItem to="/admin" end icon={Shield} label="Ecosistema" />
                <AdminGestionNavGroup />
                <AdminDatosNavGroup />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarUserFooter />
      </Sidebar>
    );
  }

  return (
    <Sidebar>
      <SidebarHeader className="border-b border-border p-5">
        <Link to="/" className="inline-flex items-center gap-2 text-md font-medium text-text">
          <img src="/logo.svg" alt="" className="h-6 w-6 shrink-0" />
          <BrandName title className="text-lg" />
        </Link>
        {startup && (
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            {/* El nombre de la startup ya se ve en el header (orgLabel, ver
                AppLayout.tsx) — mostrarlo también aquí quedaba duplicado.
                Se conserva la etapa: es información que no está en ningún
                otro lado del shell. */}
            <StageBadge stage={startup.stage} />
          </div>
        )}
      </SidebarHeader>

      <SidebarContent className="px-3 py-4">
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.slice(0, 2).map((item) => (
                <SectionNavItem key={item.url} to={item.url} end={item.end} icon={item.icon} label={item.title} />
              ))}
              <MetricsNavGroup />
              {items.slice(2).map((item) => (
                <SectionNavItem key={item.url} to={item.url} end={item.end} icon={item.icon} label={item.title} />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarUserFooter />
    </Sidebar>
  );
}
