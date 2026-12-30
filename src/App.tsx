import { AnalyticsSession } from "@/components/AnalyticsSession";
import { LegalGate } from "@/components/legal/LegalGate";
import { lazy, Suspense, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import { RouteTitle } from "@/components/RouteTitle";
import { ScrollToTop } from "@/components/ScrollToTop";
import { analyticsBeforeSend } from "@/lib/navigation";
import { installReadOnlyFetchGuard } from "@/lib/readOnly";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { LoadingState } from "@/components/LoadingState";
import { RequireStartup } from "@/components/RequireStartup";
import { LegacyUrlGate } from "@/components/LegacyUrlGate";
import { SheetsGate } from "@/components/SheetsGate";
import Index from "./pages/Index";
import Login from "./pages/Login";
import Onboarding from "./pages/Onboarding";
import Invitations from "./pages/Invitations";
import FundInvitation from "./pages/FundInvitation";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import Settings from "./pages/Settings";
import Account from "./pages/Account";
import Connections from "./pages/Connections";
import Plan from "./pages/Plan";
import ConnectAi from "./pages/ConnectAi";
import NotFound from "./pages/NotFound";

// Role-gated route groups — lazy-loaded so an admin never downloads the
// founder/investor chunks (recharts included) and vice versa.
const Roadmap = lazy(() => import("./pages/Roadmap"));
const Metrics = lazy(() => import("./pages/Metrics"));
const Sources = lazy(() => import("./pages/Sources"));
const Reporting = lazy(() => import("./pages/Reporting"));
const ReportEditor = lazy(() => import("./pages/ReportEditor"));
const DataRoom = lazy(() => import("./pages/DataRoom"));
const FundProfile = lazy(() => import("./pages/FundProfile"));

const Admin = lazy(() => import("./pages/Admin"));
const AdminStartup = lazy(() => import("./pages/AdminStartup"));
const AdminCompanies = lazy(() => import("./pages/AdminCompanies"));
const AdminUsers = lazy(() => import("./pages/AdminUsers"));
const AdminFunds = lazy(() => import("./pages/AdminFunds"));
const AdminFund = lazy(() => import("./pages/AdminFund"));
const AdminFinancialData = lazy(() => import("./pages/AdminFinancialData"));
const AdminPlansPage = lazy(() => import("./pages/AdminPlansPage"));
const AdminRoadmap = lazy(() => import("./pages/AdminRoadmap"));
const AdminConnections = lazy(() => import("./pages/AdminConnections"));

const InvestorOverview = lazy(() => import("./pages/InvestorOverview"));
const InvestorPortfolio = lazy(() => import("./pages/InvestorPortfolio"));
const InvestorCompany = lazy(() => import("./pages/InvestorCompany"));
const FundMetricRequirements = lazy(() => import("./pages/FundMetricRequirements"));
const InvestorTasks = lazy(() => import("./pages/InvestorTasks"));
// Catálogo interno del sistema de diseño: solo en desarrollo. En producción import.meta.env.DEV es false, la rama
// se elimina y el build no incluye la página.
const DesignSystem = import.meta.env.DEV ? lazy(() => import("./pages/DesignSystem")) : null;
// Vista previa del PDF del reporte: solo desarrollo, se quita al cerrar la revisión del PDF.
const PdfPreview = import.meta.env.DEV ? lazy(() => import("./pages/PdfPreview")) : null;

// Se monta por encima de AuthProvider para no pedir sesión (la API local no la puede leer). En producción PdfPreview es null
// y este componente solo devuelve a sus hijos.
function DevPdfPreviewGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  if (PdfPreview && pathname === "/dev/pdf") {
    return (
      <Suspense fallback={<LoadingState variant="fullScreen" />}>
        <PdfPreview />
      </Suspense>
    );
  }
  return <>{children}</>;
}
// Entorno aislado para validar la dirección de producto antes de migrar la UI
// productiva. No consume APIs ni sustituye rutas existentes.

// /portfolio/:company_id es la ruta vieja (previa al rediseño Investor
// 2026-08-23) — se mantiene funcionando para links ya compartidos,
// redirige al Company Workspace nuevo en vez de 404.
function RedirectToCompanyWorkspace() {
  const { company_id } = useParams<{ company_id: string }>();
  const { search, hash } = useLocation();
  return <Navigate to={`/companies/${company_id}${search}${hash}`} replace />;
}

const queryClient = new QueryClient();

// 403 plan_read_only: un solo lugar para todos los fetch de la app (spec 6.7).
installReadOnlyFetchGuard();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <Analytics beforeSend={analyticsBeforeSend} />
      <BrowserRouter>
        <RouteTitle />
        <ScrollToTop />
        <DevPdfPreviewGate>
        <AuthProvider>
          <AnalyticsSession />
          <LegalGate>
          <Suspense fallback={<LoadingState variant="fullScreen" />}>
          <LegacyUrlGate>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/login" element={<Login />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/invitations" element={<Invitations />} />
            {/* Pública: el token llega en el fragmento y la página lo quita antes de cualquier POST (spec 8.3). */}
            <Route path="/invitacion-fondo" element={<FundInvitation />} />
            <Route path="/r" element={<Register />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/roadmap" element={<RequireStartup><Roadmap /></RequireStartup>} />
            <Route path="/metrics" element={<RequireStartup><Metrics /></RequireStartup>} />
            <Route path="/metrics/:metricId" element={<RequireStartup><Metrics /></RequireStartup>} />
            <Route path="/growth-tracker/sheets" element={<SheetsGate><RequireStartup><Sources /></RequireStartup></SheetsGate>} />
            <Route path="/reporting" element={<Reporting />} />
            <Route path="/reporting/:reportId" element={<RequireStartup><ReportEditor /></RequireStartup>} />
            <Route path="/data-room" element={<RequireStartup><DataRoom /></RequireStartup>} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/settings/memoria" element={<Settings />} />
            <Route path="/settings/conexiones-ia" element={<Settings />} />
            <Route path="/account" element={<Account />} />
            <Route path="/plan" element={<Plan />} />
            <Route path="/conectar-ia/:txId" element={<ConnectAi />} />
            <Route path="/funds/:fund_id" element={<FundProfile />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/admin/startup/:id" element={<AdminStartup />} />
            <Route path="/admin/companies" element={<AdminCompanies />} />
            <Route path="/admin/users" element={<AdminUsers />} />
            <Route path="/admin/funds" element={<AdminFunds />} />
            <Route path="/admin/funds/:id" element={<AdminFund />} />
            <Route path="/admin/financial-data" element={<AdminFinancialData />} />
            <Route path="/admin/plans" element={<AdminPlansPage />} />
            <Route path="/admin/roadmap" element={<AdminRoadmap />} />
            <Route path="/admin/connections" element={<AdminConnections />} />
            <Route path="/overview" element={<InvestorOverview />} />
            <Route path="/portfolio" element={<InvestorPortfolio />} />
            <Route path="/companies/:company_id" element={<InvestorCompany />} />
            <Route path="/tasks" element={<InvestorTasks />} />
            <Route path="/requisitos" element={<FundMetricRequirements />} />
            {/* Rutas viejas, previas al rediseño Investor 2026-08-23 — se
                mantienen como redirect para no romper links compartidos. */}
            <Route path="/analiticas" element={<Navigate to="/portfolio?mode=compare" replace />} />
            <Route path="/portfolio/:company_id" element={<RedirectToCompanyWorkspace />} />
            {/* /admin/organizations es la pantalla vieja de gestión de
                organizations (acceso directo a datos, pre-migración) — superada por
                /admin/funds (manage-funds real) + la invitación self-service
                de MyOrganization.tsx (invite-member-by-email). Redirect, no
                404, por si algún admin tiene el link viejo guardado. */}
            <Route path="/admin/organizations" element={<Navigate to="/admin/funds" replace />} />
            <Route path="/conexiones" element={<Connections />} />
            {DesignSystem ? <Route path="/design-system" element={<DesignSystem />} /> : null}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </LegacyUrlGate>
          </Suspense>
          </LegalGate>
        </AuthProvider>
        </DevPdfPreviewGate>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
