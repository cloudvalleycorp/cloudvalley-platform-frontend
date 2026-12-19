import {
  LayoutDashboard,
  Map,
  BarChart3,
  FolderOpen,
  Shield,
  Network,
  Building2,
  Users,
  FileBarChart,
  Compass,
  Landmark,
  ListTodo,
  SlidersHorizontal,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { IconButton, NavItem, NavList } from "@/components/ds";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAuth } from "@/contexts/AuthContext";
import { useStartup } from "@/hooks/useStartup";
import { StageBadge } from "./StageBadge";
import { cn } from "@/lib/utils";
import { parseMetricsTab, metricsTabUrl, type MetricsTab } from "@/lib/metricsNavigation";
import { useHasSheetConnections } from "@/hooks/useHasSheetConnections";
import { SHEETS_VISIBLE } from "@/lib/features";
import { BrandName } from "@/components/brand/BrandName";

// La identidad de quien está conectado vive solo en la barra superior (AppLayout), con su menú (INV-56).

// `end: false` para las secciones que tienen sub-rutas propias (/metrics/:id,
// /reporting/:id, /portfolio/:id) — si no, el ítem solo se marca activo en la
// URL exacta y se apaga apenas entrás al detalle de una métrica, un reporte o
// una empresa del portfolio.
const items = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard, end: true },
  { title: "Tareas", url: "/roadmap", icon: Map, end: true },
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
  { tab: "overview", label: "Resumen" },
  { tab: "sources", label: "Fuentes de datos" },
  { tab: "health", label: "Salud de datos" },
  // FND-26: "Explorador" pasa a "Valores" (sustantivo: mirar y cargar; coincide con "Cargar valores"). El valor de ?tab= no cambia.
  { tab: "explorer", label: "Valores" },
];

// /metrics/:metricId no lleva ?tab= (fuerza Valores desde Metrics.tsx) —
// se resuelve acá también para que el sub-ítem correcto quede resaltado.
// /growth-tracker/sheets es la pantalla de gestión detrás de "Fuentes de
// datos" (ver GrowthTrackerSheets.tsx) — mismo criterio.
function currentMetricsTab(pathname: string, search: string): MetricsTab | null {
  if (pathname.startsWith("/growth-tracker/sheets")) return "sources";
  if (pathname === "/metrics") return parseMetricsTab(new URLSearchParams(search));
  if (pathname.startsWith("/metrics/")) return "explorer";
  return null;
}

// Grupo colapsable (FND-26): el rótulo "Métricas" navega a /metrics (Resumen) y la flecha, aparte, solo pliega o despliega,
// igual que PortfolioNavGroup. Antes el padre era un botón que solo desplegaba (2 clics para llegar al Resumen).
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
        <div className="flex items-center gap-2">
          <NavItem asChild active={inMetricsArea && !open} icon={<BarChart3 aria-hidden="true" />} className="flex-1 min-w-0">
            <Link to={metricsTabUrl("overview")}>
              <span className="flex-1 truncate">Métricas</span>
            </Link>
          </NavItem>
          <CollapsibleTrigger asChild>
            <IconButton
              variant="ghost"
              size="sm"
              label={open ? "Colapsar Métricas" : "Expandir Métricas"}
              icon={<ChevronDown aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />}
            />
          </CollapsibleTrigger>
        </div>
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
// La ruta (/requisitos?tab=segments) y el código se conservan. Hoy ya no hay consumidor del interruptor en el menú: si se
// activa, Segmentos necesita su propia lógica de activo (el ítem "Requisitos" se marca por pathname).
export const SHOW_OUT_OF_MVP_INVESTOR_NAV = false;

// INV-18: dentro del Portfolio, Catálogo y Comparar conservan segmento, cohorte y búsqueda de la URL actual.
// Desde otra ruta los enlaces van limpios (los filtros viejos no se arrastran de /overview ni de otra pantalla).
const PORTFOLIO_FILTER_KEYS = ["segmento", "cohorte", "q"] as const;
function portfolioHref(pathname: string, search: string, mode?: "compare"): string {
  const params = new URLSearchParams();
  if (pathname === "/portfolio") {
    const current = new URLSearchParams(search);
    for (const key of PORTFOLIO_FILTER_KEYS) {
      const value = current.get(key);
      if (value) params.set(key, value);
    }
  }
  // mode va primero: la URL queda /portfolio?mode=compare&segmento=...
  const query = new URLSearchParams(mode ? { mode } : undefined);
  params.forEach((v, k) => query.set(k, v));
  const qs = query.toString();
  return qs ? `/portfolio?${qs}` : "/portfolio";
}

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
        <div className="flex items-center gap-2">
          <NavItem asChild active={inPortfolioArea && !open} icon={<Building2 aria-hidden="true" />} className="flex-1 min-w-0">
            <Link to={portfolioHref(pathname, search)}>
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
            { to: portfolioHref(pathname, search), label: "Catálogo", active: inPortfolioArea && !isCompare },
            ...(SHOW_COMPARE_NAV && canCompare ? [{ to: portfolioHref(pathname, search, "compare"), label: "Comparar", active: inPortfolioArea && isCompare }] : []),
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
function SectionNavItem({ to, end, icon: Icon, label, extraActivePrefix }: { to: string; end: boolean; icon: LucideIcon; label: string; extraActivePrefix?: string }) {
  const { pathname } = useLocation();
  const active = isNavActive(pathname, to, end) || (!!extraActivePrefix && isNavActive(pathname, extraActivePrefix, false));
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
                {/* Portfolio es un grupo con Catálogo y Comparar. "Requisitos" es un ítem plano (INV-17, antes el
                    grupo "Gestión" tenía un solo hijo visible); /requisitos?tab=segments sigue activo por pathname.
                    Si se activa SHOW_OUT_OF_MVP_INVESTOR_NAV, Segmentos necesita su propia lógica de activo. */}
                <SectionNavItem to="/overview" end icon={Compass} label="Resumen" />
                <PortfolioNavGroup />
                <SectionNavItem to="/reporting" end={false} icon={FileBarChart} label="Reporting" />
                <SectionNavItem to="/data-room" end icon={FolderOpen} label="Data Room" />
                <SectionNavItem to="/tasks" end icon={ListTodo} label="Tareas" />
                <SectionNavItem to="/requisitos" end icon={SlidersHorizontal} label="Requisitos" />
                <SectionNavItem to="/conexiones" end icon={Network} label="Conexiones" />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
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
                {/* ADM-13: menú plano de 8 ítems a 1 clic, sin grupos. "Ecosistema" solo se marca en /admin exacto;
                    el resto por prefijo (startups incluye el detalle /admin/startup/:id). */}
                <SectionNavItem to="/admin" end icon={Shield} label="Ecosistema" />
                <SectionNavItem to="/admin/companies" end={false} icon={Building2} label="Startups" extraActivePrefix="/admin/startup" />
                <SectionNavItem to="/admin/funds" end={false} icon={Landmark} label="Fondos" />
                <SectionNavItem to="/admin/users" end={false} icon={Users} label="Usuarios" />
                <SectionNavItem to="/admin/connections" end={false} icon={Network} label="Conexiones" />
                <SectionNavItem to="/admin/financial-data" end={false} icon={BarChart3} label="Planes y datos" />
                <SectionNavItem to="/admin/plans" end={false} icon={SlidersHorizontal} label="Ajustes de la plataforma" />
                <SectionNavItem to="/admin/roadmap" end={false} icon={ListTodo} label="Catálogo de tareas" />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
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
    </Sidebar>
  );
}
