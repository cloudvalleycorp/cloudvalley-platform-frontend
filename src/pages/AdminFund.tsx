import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { Badge, Button, Card, CardMessage, CardRow, CardRows } from "@/components/ds";
import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { BackLink } from "@/components/BackLink";
import { PageHeader } from "@/components/PageHeader";
import { LoadingCard } from "@/components/LoadingCard";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE_URL } from "@/lib/apiConfig";
import { Building2 } from "lucide-react";
import { FundPlanPanel } from "@/components/admin/FundPlanPanel";
import { LoadingState } from "@/components/LoadingState";
import { sectionAnchorDomId, useSectionAnchor } from "@/hooks/useSectionAnchor";

const LIST_FUNDS_URL = `${API_BASE_URL}/list-funds`;
const LIST_ALL_CONNECTIONS_URL = `${API_BASE_URL}/list-all-connections`;

// A diferencia de AdminStartup.tsx, no hay campo de notas internas para
// fondos todavía — Bloque 1 (metadata editable admin-only) solo se pidió y
// confirmó para companies (stage/business_model/internal_notes viven en
// manage-companies/get-company-profile). Si hace falta lo mismo para
// fondos, es un pedido de backend nuevo — no se inventa acá.
type Fund = {
  fund_id: string;
  name: string;
  is_active: boolean;
  is_demo: boolean;
  created_at: string | null;
};
type PendingConnection = {
  connection_id: string;
  status: string;
  company_id: string;
  company_name: string;
};

export default function AdminFund() {
  const { id } = useParams();
  const { isAdmin, loading } = useAuth();

  // Misma clave de caché que AdminFunds: la lista es la misma respuesta (AUD-003 sigue abierta: no hay lectura por id).
  const fundsQuery = useQuery({
    queryKey: ["admin-funds"],
    queryFn: async () => {
      const res = await fetch(LIST_FUNDS_URL, { credentials: "include" });
      assertOk(res);
      const data = await res.json();
      return Array.isArray(data?.funds) ? (data.funds as Fund[]) : [];
    },
    enabled: !!id && isAdmin,
    retry: retryUnlessClientError,
  });
  const fund = fundsQuery.data?.find((f) => f.fund_id === id) ?? null;
  const loadingFund = fundsQuery.isLoading;

  // undefined = no cargó: no se muestra como cero.
  const connectionsQuery = useQuery({
    queryKey: ["admin-fund-connections", id],
    queryFn: async () => {
      const res = await fetch(`${LIST_ALL_CONNECTIONS_URL}?fund_id=${encodeURIComponent(id ?? "")}`, { credentials: "include" });
      assertOk(res);
      const data = await res.json();
      return Array.isArray(data?.connections) ? (data.connections as PendingConnection[]) : [];
    },
    enabled: !!id && isAdmin,
    retry: retryUnlessClientError,
  });
  const loadedConnections = connectionsQuery.data ?? null;
  const connectionsFailed = connectionsQuery.isError && !connectionsQuery.data;
  // Sesión vencida: a /login conservando el destino (un "Reintentar" seguiría fallando).
  useUnauthorizedRedirect(errorStatus(fundsQuery.error) ?? errorStatus(connectionsQuery.error));
  const connections = loadedConnections ?? [];
  const activePortfolio = connections.filter((c) => c.status === "connected");
  const pendingCount = connections.filter((c) => c.status === "pending").length;
  // `?block=plan` baja y enfoca la tarjeta del plan cuando la ficha ya tiene su altura final.
  const [planLoaded, setPlanLoaded] = useState(false);
  const onPlanLoaded = useCallback(() => setPlanLoaded(true), []);
  useSectionAnchor(["plan"], planLoaded && (loadedConnections !== null || connectionsFailed));

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="page-container">
        <BackLink to="/admin/funds" label="Volver a Fondos" className="mb-6" />

        {loadingFund ? (
          <LoadingCard lines={4} />
        ) : fundsQuery.isError ? (
          <LoadError what="este fondo" status={errorStatus(fundsQuery.error)} onRetry={() => void fundsQuery.refetch()} forbiddenHint="Solo un admin puede verlo." />
        ) : !fund ? (
          <EmptyState
            icon={Building2}
            title="No encontramos este fondo."
            description="Puede que ya no exista o que el enlace esté mal escrito. Vuelve a Fondos y ábrelo desde la lista."
          />
        ) : (
          <>
            <PageHeader
              title={
                <span className="inline-flex items-center gap-2">
                  {fund.name}
                  {fund.is_demo && (
                    <Badge>Demo</Badge>
                  )}
                </span>
              }
              subtitle={fund.is_active ? "Activo" : "Inactivo"}
            />

            <div className="space-y-5">
              <div className="space-y-5">
                <Card title="Salud del fondo">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <p className="text-xs text-text-secondary">Portfolio</p>
                      <p className={loadedConnections ? "font-display text-display-md leading-tight tabular-nums mt-2" : "text-base mt-2 text-text-secondary"}>{loadedConnections ? activePortfolio.length : "Sin dato"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">Conexiones pendientes</p>
                      <p className={loadedConnections ? "font-display text-display-md leading-tight tabular-nums mt-2" : "text-base mt-2 text-text-secondary"}>{loadedConnections ? pendingCount : "Sin dato"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary">Se unió</p>
                      <p className="text-base mt-2">
                        {fund.created_at ? new Date(fund.created_at).toLocaleDateString("es-AR") : "Sin dato"}
                      </p>
                    </div>
                  </div>
                </Card>

                <div id={sectionAnchorDomId("plan")} tabIndex={-1} className="scroll-mt-header rounded-card outline-none focus-visible:shadow-focus">
                  <Card>
                    <FundPlanPanel fundId={fund.fund_id} fundName={fund.name} onLoaded={onPlanLoaded} />
                  </Card>
                </div>

                <Card title={loadedConnections ? `Portfolio (${activePortfolio.length})` : "Portfolio"}>
                  {connectionsFailed ? (
                    <CardMessage tone="error" onRetry={() => void connectionsQuery.refetch()}>
                      No pudimos cargar las conexiones de este fondo.
                    </CardMessage>
                  ) : !loadedConnections ? (
                    <LoadingState variant="inline" />
                  ) : activePortfolio.length === 0 ? (
                    <>
                      <CardMessage tone="empty">
                        Todavía no hay startups conectadas. Aquí verás las que este fondo puede consultar. Para conectar una, edita el fondo desde Fondos.
                      </CardMessage>
                      <Button asChild variant="secondary" size="sm" className="self-start">
                        <Link to="/admin/funds">Abrir Fondos</Link>
                      </Button>
                    </>
                  ) : (
                    <CardRows>
                      {activePortfolio.map((c) => (
                        <CardRow key={c.connection_id}>
                          <Link to={`/admin/startup/${c.company_id}`} className="hit-target w-full text-base hover:underline">
                            {c.company_name}
                          </Link>
                        </CardRow>
                      ))}
                    </CardRows>
                  )}
                </Card>
              </div>

            </div>
          </>
        )}
      </div>

    </AppLayout>
  );
}
