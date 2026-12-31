import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { originState } from "@/lib/navigation";
import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
} from "@/components/ui/command";
import { DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ds";
import { usePortfolioTasks } from "@/hooks/usePortfolioTasks";
import { useRoadmap } from "@/hooks/useRoadmap";
import { API_BASE_URL } from "@/lib/apiConfig";
import { Compass, Building2, FileBarChart, FolderOpen, ListTodo, Network, SlidersHorizontal, LayoutDashboard, Map, BarChart3, Table2, Settings, Shield, Users, Landmark, DollarSign } from "lucide-react";

// Mismas URLs que ya arma cada página admin por su cuenta (Admin.tsx,
// AdminCompanies.tsx, AdminUsers.tsx, AdminFunds.tsx) — sin lib compartida
// hoy, se replica el mismo patrón acá en vez de forzar un refactor de 5
// archivos solo para esto.
const LIST_COMPANIES_URL = `${API_BASE_URL}/list-companies`;
const LIST_USERS_URL = `${API_BASE_URL}/list-users`;
const LIST_FUNDS_URL = `${API_BASE_URL}/list-funds`;

type AdminCompany = { company_id: string; name: string };
type AdminUser = { user_id: string; full_name: string | null; email: string };
type AdminFund = { fund_id: string; name: string };

// MVP sin backend nuevo (P1, ver documento de diseño): indexa en cliente lo
// que ya está disponible sin fetches nuevos (empresas, de useAuth) más
// tareas (un solo fetch liviano, solo mientras el palette está abierto).
// Documentos/métricas de cada empresa quedan afuera de este MVP — indexarlos
// bien requeriría un fetch por empresa, no vale la pena para una primera
// versión client-side.
const NAV_SHORTCUTS_INVESTOR = [
  { label: "Resumen", to: "/overview", icon: Compass, keywords: ["overview"] },
  { label: "Portfolio", to: "/portfolio", icon: Building2 },
  { label: "Reporting", to: "/reporting", icon: FileBarChart },
  { label: "Data Room", to: "/data-room", icon: FolderOpen },
  { label: "Tareas", to: "/tasks", icon: ListTodo, keywords: ["roadmap", "tasks"] },
  { label: "Requisitos", to: "/requisitos", icon: SlidersHorizontal, keywords: ["gestion", "gestión", "metricas", "métricas"] },
  { label: "Conexiones", to: "/conexiones", icon: Network },
];

// Refactor de Dashboard/Roadmap/Data Room (2026-09-04) — antes el Asistente
// (y este palette) eran investor-only; el founder tenía sus propios destinos,
// no los de arriba (/overview, /portfolio, /tasks no existen para su rol).
const NAV_SHORTCUTS_FOUNDER = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
  { label: "Tareas", to: "/roadmap", icon: Map, keywords: ["roadmap", "tasks"] },
  { label: "Métricas", to: "/metrics", icon: BarChart3, keywords: ["resumen"] },
  { label: "Valores", to: "/metrics?tab=explorer", icon: Table2, keywords: ["explorador", "cargar", "carga"] },
  { label: "Data Room", to: "/data-room", icon: FolderOpen },
  { label: "Reporting", to: "/reporting", icon: FileBarChart },
  { label: "Configuración", to: "/settings", icon: Settings },
];

// Tope de tareas del fundador en la búsqueda; si hay más se avisa (AUD-032).
const FOUNDER_TASKS_LIMIT = 20;

// Admin (sumado 2026-09-21, Fase 7 del plan de Admin) — antes `role==="admin"`
// quedaba afuera de este palette a propósito (ver AppLayout.tsx, el botón
// "Buscar" ni se mostraba). Nombres/rutas en paridad con el sidebar
// reorganizado (AppSidebar.tsx, menú plano del admin, ADM-13).
export const NAV_SHORTCUTS_ADMIN = [
  { label: "Ecosistema", to: "/admin", icon: Shield },
  { label: "Startups", to: "/admin/companies", icon: Building2 },
  { label: "Fondos", to: "/admin/funds", icon: Landmark },
  { label: "Usuarios", to: "/admin/users", icon: Users },
  { label: "Conexiones", to: "/admin/connections", icon: Network },
  { label: "Planes y datos", to: "/admin/financial-data", icon: DollarSign },
  { label: "Ajustes de la plataforma", to: "/admin/plans", icon: DollarSign, keywords: ["planes y cobros", "registro", "altas", "enlaces", "invitaciones", "turnstile", "pendientes", "startups nuevas"] },
  { label: "Ajustes: planes y cobertura Premium", to: "/admin/plans?block=funds", icon: DollarSign, keywords: ["planes y cobros", "planes", "cobros", "cobertura", "premium", "piloto", "topes", "conexiones", "fondos", "cupos"] },
  { label: "Límite total de conexiones", to: "/admin/plans?block=seats", icon: DollarSign, keywords: ["límite", "limite", "tope", "piloto"] },
  { label: "Ajustes: IA", to: "/admin/plans?block=settings", icon: DollarSign, keywords: ["ia", "inteligencia artificial", "créditos", "consultas", "asistente", "tope mensual"] },
  { label: "Ajustes: correos y legal", to: "/admin/plans?block=legal", icon: DollarSign, keywords: ["legal", "legales", "términos", "privacidad", "correos", "no enviar", "supresión", "no volver a escribir"] },
  { label: "Catálogo de tareas", to: "/admin/roadmap", icon: Map, keywords: ["roadmap", "catálogo roadmap"] },
];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companies: { id: string; name: string }[];
  role: "investor" | "user" | "admin";
  companyId?: string | null;
};

export function GlobalSearch({ open, onOpenChange, companies, role, companyId }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  // page_size chico — el palette es para encontrar algo puntual rápido, no
  // para listar todo el inbox; con texto el propio Command ya filtra client-side.
  // Cada hook solo se pide de verdad para el rol al que le corresponde
  // (usePortfolioTasks es cross-company de fondo, useRoadmap es de una sola
  // startup) — pedir el que no aplica sería un request desperdiciado o, en
  // el caso de useRoadmap con companyId null, directamente deshabilitado.
  const portfolio = usePortfolioTasks({ page_size: 50 }, role === "investor");
  const portfolioTasks = portfolio.tasks;
  const roadmap = useRoadmap(role === "user" ? companyId ?? null : null);
  const roadmapTasks = roadmap.tasks;
  // Si fallan las tareas, el panel lo dice en vez de quedar sin el grupo "Tareas" como si no hubiera.
  const tasksFailed = role === "investor" ? portfolio.isError : role === "user" ? roadmap.error : false;
  const tasksStatus = role === "investor" ? portfolio.errorStatus : role === "user" ? roadmap.errorStatus : null;
  useUnauthorizedRedirect(tasksStatus);
  const retryTasks = () => (role === "investor" ? portfolio.retry() : roadmap.retry());

  // Admin no tiene, a nivel AppLayout, ningún fetch de empresas/usuarios/
  // fondos corriendo siempre (a diferencia de investor/founder, que ya usan
  // esos datos en el resto de la pantalla) — pedirlos ahí arriba solo para
  // este palette desperdiciaría requests en cada pantalla admin que no los
  // necesita. Se piden acá, perezoso, solo la primera vez que se abre.
  const [adminCompanies, setAdminCompanies] = useState<AdminCompany[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [adminFunds, setAdminFunds] = useState<AdminFund[]>([]);
  const [adminLoaded, setAdminLoaded] = useState(false);
  const [adminFailed, setAdminFailed] = useState(false);
  const [adminAttempt, setAdminAttempt] = useState(0);
  useEffect(() => {
    if (role !== "admin" || !open || adminLoaded) return;
    setAdminLoaded(true);
    setAdminFailed(false);
    (async () => {
      try {
        const [companiesRes, usersRes, fundsRes] = await Promise.all([
          fetch(LIST_COMPANIES_URL, { credentials: "include" }),
          fetch(LIST_USERS_URL, { credentials: "include" }),
          fetch(LIST_FUNDS_URL, { credentials: "include" }),
        ]);
        if (!companiesRes.ok || !usersRes.ok || !fundsRes.ok) setAdminFailed(true);
        const [companiesData, usersData, fundsData] = await Promise.all([
          companiesRes.ok ? companiesRes.json() : { companies: [] },
          usersRes.ok ? usersRes.json() : { users: [] },
          fundsRes.ok ? fundsRes.json() : { funds: [] },
        ]);
        setAdminCompanies(Array.isArray(companiesData?.companies) ? companiesData.companies : []);
        setAdminUsers(Array.isArray(usersData?.users) ? usersData.users : []);
        setAdminFunds(Array.isArray(fundsData?.funds) ? fundsData.funds : []);
      } catch {
        // Sin red o con una respuesta ilegible: el panel avisa y deja reintentar; "Ir a" sigue funcionando.
        setAdminFailed(true);
      }
    })();
  }, [role, open, adminLoaded, adminAttempt]);
  const retryAdmin = () => {
    setAdminLoaded(false);
    setAdminAttempt((n) => n + 1);
  };

  const navShortcuts = role === "user" ? NAV_SHORTCUTS_FOUNDER : role === "admin" ? NAV_SHORTCUTS_ADMIN : NAV_SHORTCUTS_INVESTOR;
  const openFounderTasks = roadmapTasks.filter((t) => t.status !== "done");
  const founderTasks = openFounderTasks.slice(0, FOUNDER_TASKS_LIMIT);

  const go = (to: string) => {
    onOpenChange(false);
    navigate(to, to.startsWith("/companies/") ? { state: originState(location) } : undefined);
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      {/* Visualmente oculto — Radix exige un DialogTitle para lectores de
          pantalla, el input de abajo ya es el título visible real. */}
      <DialogTitle className="sr-only">Buscar</DialogTitle>
      <DialogDescription className="sr-only">
        Buscar {role === "user" ? "una tarea" : role === "admin" ? "una startup, un usuario o un fondo" : "una startup o una tarea"}, o ir a una sección de la plataforma.
      </DialogDescription>
      <CommandInput
        placeholder={
          role === "user"
            ? "Buscar una tarea, o ir a una sección…"
            : role === "admin"
              ? "Buscar una startup, un usuario, un fondo…"
              : "Buscar una startup, una tarea, o ir a una sección…"
        }
      />
      <CommandList>
        <CommandEmpty>Sin resultados.</CommandEmpty>
        {tasksFailed && (
          <div role="alert" className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs text-text-secondary">
            <span>
              {tasksStatus === 403
                ? "No tienes permiso para ver las tareas."
                : tasksStatus === 401
                  ? "Tu sesión terminó. Inicia sesión de nuevo para buscar tareas."
                  : "No pudimos cargar las tareas."}
            </span>
            {tasksStatus !== 401 && tasksStatus !== 403 && (
              <Button variant="ghost" size="sm" onClick={retryTasks}>
                Reintentar
              </Button>
            )}
          </div>
        )}
        {role === "admin" && adminFailed && (
          <div role="alert" className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs text-text-secondary">
            <span>No pudimos cargar las startups, los fondos y los usuarios.</span>
            <Button variant="ghost" size="sm" onClick={retryAdmin}>
              Reintentar
            </Button>
          </div>
        )}
        <CommandGroup heading="Ir a">
          {navShortcuts.map((s) => (
            <CommandItem key={s.to} value={s.label} keywords={"keywords" in s ? s.keywords : undefined} onSelect={() => go(s.to)}>
              <s.icon size={14} strokeWidth={1.5} className="mr-2 text-text-secondary" aria-hidden="true" />
              {s.label}
            </CommandItem>
          ))}
        </CommandGroup>
        {role === "investor" && companies.length > 0 && (
          <CommandGroup heading="Startups">
            {companies.map((c) => (
              <CommandItem key={c.id} value={`company-${c.id}`} keywords={[c.name]} onSelect={() => go(`/companies/${c.id}`)}>
                <Building2 size={14} strokeWidth={1.5} className="mr-2 text-text-secondary" aria-hidden="true" />
                {c.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {role === "investor" && portfolioTasks.length > 0 && (
          <CommandGroup heading="Tareas">
            {portfolioTasks.map((t) => (
              <CommandItem
                key={t.startup_task_id}
                value={`task-${t.startup_task_id}`}
                keywords={[t.title, t.company_name]}
                onSelect={() => go(`/companies/${t.company_id}?tab=tasks`)}
              >
                <ListTodo size={14} strokeWidth={1.5} className="mr-2 text-text-secondary" aria-hidden="true" />
                <span className="truncate">{t.title}</span>
                <CommandShortcut>{t.company_name}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {role === "user" && founderTasks.length > 0 && (
          <CommandGroup heading="Tareas">
            {founderTasks.map((t) => (
              <CommandItem
                key={t.startup_task_id}
                value={`task-${t.startup_task_id}`}
                keywords={[t.title]}
                onSelect={() => go(`/roadmap?task=${encodeURIComponent(t.startup_task_id)}`)}
              >
                <ListTodo size={14} strokeWidth={1.5} className="mr-2 text-text-secondary" aria-hidden="true" />
                <span className="truncate">{t.title}</span>
              </CommandItem>
            ))}
            {openFounderTasks.length > founderTasks.length && (
              <p className="px-3 py-2 text-xs text-text-secondary">
                Se muestran las primeras {founderTasks.length} de {openFounderTasks.length} tareas. Las demás están en Roadmap.
              </p>
            )}
          </CommandGroup>
        )}
        {role === "admin" && adminCompanies.length > 0 && (
          <CommandGroup heading="Startups">
            {adminCompanies.map((c) => (
              <CommandItem key={c.company_id} value={`company-${c.company_id}`} keywords={[c.name]} onSelect={() => go(`/admin/startup/${c.company_id}`)}>
                <Building2 size={14} strokeWidth={1.5} className="mr-2 text-text-secondary" aria-hidden="true" />
                {c.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {role === "admin" && adminFunds.length > 0 && (
          <CommandGroup heading="Fondos">
            {adminFunds.map((f) => (
              <CommandItem key={f.fund_id} value={`fund-${f.fund_id}`} keywords={[f.name]} onSelect={() => go(`/admin/funds/${encodeURIComponent(f.fund_id)}`)}>
                <Landmark size={14} strokeWidth={1.5} className="mr-2 text-text-secondary" aria-hidden="true" />
                {f.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {role === "admin" && adminUsers.length > 0 && (
          <CommandGroup heading="Usuarios">
            {adminUsers.map((u) => (
              <CommandItem
                key={u.user_id}
                value={`user-${u.user_id}`}
                keywords={[u.full_name ?? "", u.email]}
                onSelect={() => go("/admin/users")}
              >
                <Users size={14} strokeWidth={1.5} className="mr-2 text-text-secondary" aria-hidden="true" />
                <span className="truncate">{u.full_name ?? u.email}</span>
                <CommandShortcut>{u.email}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}

// Ctrl/Cmd+K global — llamalo una vez desde AppLayout con el setter de open.
export function useGlobalSearchShortcut(setOpen: (open: boolean) => void) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [setOpen]);
}
