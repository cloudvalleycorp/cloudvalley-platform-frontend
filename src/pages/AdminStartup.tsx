import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { BackLink } from "@/components/BackLink";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { StageBadge } from "@/components/StageBadge";
import { LoadingCard } from "@/components/LoadingCard";
import { LoadError } from "@/components/LoadError";
import { ActionLink, Badge, Button, Card, CardMessage, TextAreaField } from "@/components/ds";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { API_BASE_URL } from "@/lib/apiConfig";
import { normalizeReportStatusEntries } from "@/lib/reportStatus";
import { MANAGE_COMPANIES_URL } from "@/lib/membership";
import { latestLoadedPeriod, type ReportStatusEntry } from "@/lib/financialData";
import { LIST_ALL_CONNECTIONS_URL, type AdminConnection } from "@/lib/connections";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { lastCompletePeriod, periodName } from "@/lib/variation";
import { GATEWAY_NETWORK_MESSAGE, gatewayFailureMessage, handleGatewayError } from "@/lib/adminGateway";
import { toast } from "sonner";
import iconStyles from "@/styles/icon.module.css";
import { AlertCircle } from "lucide-react";
import { LoadingState } from "@/components/LoadingState";
import { CompanyPlanPanel } from "@/components/admin/CompanyPlanPanel";
import { BrandName } from "@/components/brand/BrandName";
import { sectionAnchorDomId, useSectionAnchor } from "@/hooks/useSectionAnchor";
import { adminBackLink } from "@/lib/adminBackLink";
import { BUSINESS_MODELS, businessModelLabel } from "@/lib/orgTaxonomy";
import { ListSelect } from "@/components/ListSelect";

const GET_COMPANY_PROFILE_URL = `${API_BASE_URL}/get-company-profile`;
const LIST_FINANCIAL_REPORT_STATUS_URL = `${API_BASE_URL}/list-report-status`;

type Stage = "pre_seed" | "seed" | "series_a";
const STAGE_LABELS: Record<Stage, string> = { pre_seed: "Pre-Seed", seed: "Seed", series_a: "Serie A" };

// Mismo shape que Startup en useStartup.ts — ese hook asume "mi propia
// startup" (usa company_id de la sesión), acá el :id de la URL es una startup
// arbitraria que un admin puede o no tener acceso a ver, así que se pide
// directo en vez de reusar el hook. internal_notes confirmado y desplegado
// 2026-09-21 (Bloque 1) — solo viene presente en la respuesta si quien llama
// es admin (nunca null "insinuando" que hay algo oculto para otros roles).
type CompanyProfile = {
  name: string;
  stage: Stage | null;
  business_model: string | null;
  industry: string | null;
  internal_notes: string | null;
};

// Mismo endpoint y misma clave de caché que AdminUsers: el conteo de la ficha sale de la misma respuesta que la lista de destino.
const LIST_USERS_URL = `${API_BASE_URL}/list-users`;
type UserRow = { user_id: string; is_active: boolean; company_id: string | null };

export default function AdminStartup() {
  const { id } = useParams();
  const { isAdmin, loading } = useAuth();
  const back = adminBackLink(useLocation().state, { to: "/admin/companies", label: "Volver a Startups" });
  const [planLoaded, setPlanLoaded] = useState(false);
  const onPlanLoaded = useCallback(() => setPlanLoaded(true), []);
  // Una sola carga con TanStack Query: guardar vuelve a pedir el perfil en silencio (refetch) sin desmontar la ficha,
  // así CompanyPlanPanel y sus diálogos conservan su estado (AUD-099).
  const profileQuery = useQuery({
    queryKey: ["admin-company-profile", id],
    queryFn: async (): Promise<CompanyProfile> => {
      const res = await fetch(`${GET_COMPANY_PROFILE_URL}?company_id=${encodeURIComponent(id ?? "")}`, { credentials: "include" });
      assertOk(res);
      const data = await res.json();
      return {
        name: data.name,
        stage: data.stage ?? null,
        business_model: data.business_model ?? null,
        industry: data.industry ?? null,
        internal_notes: data.internal_notes ?? null,
      };
    },
    enabled: !!id && isAdmin,
    retry: retryUnlessClientError,
  });
  const startup = profileQuery.data ?? null;
  const loadingStartup = profileQuery.isLoading;
  // Sesión vencida: a /login conservando el destino (un "Reintentar" seguiría fallando).
  useUnauthorizedRedirect(errorStatus(profileQuery.error));

  // Sin `period`, list-report-status devuelve todos los estados de la startup (verificado en el backend,
  // growth_tracker/list-report-status/main.py). El último mes con datos se calcula acá.
  // `undefined` = cargando; `null` = la startup no tiene datos cargados; `healthFailed` = la carga falló (nunca se inventa un estado).
  const [latestLoaded, setLatestLoaded] = useState<ReturnType<typeof latestLoadedPeriod> | undefined>(undefined);
  const [healthFailed, setHealthFailed] = useState(false);
  const [healthRun, setHealthRun] = useState(0);
  // La misma respuesta de list-report-status alimenta "Últimos reportes" (sin pedir nada más).
  const [statuses, setStatuses] = useState<Pick<ReportStatusEntry, "period" | "status">[]>([]);
  useEffect(() => {
    if (!id || !isAdmin) return;
    let cancelled = false;
    setLatestLoaded(undefined);
    setHealthFailed(false);
    const params = new URLSearchParams({ company_id: id });
    fetch(`${LIST_FINANCIAL_REPORT_STATUS_URL}?${params.toString()}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data?.statuses)) {
          const normalized = normalizeReportStatusEntries<ReportStatusEntry>(data.statuses);
          setStatuses(normalized);
          setLatestLoaded(latestLoadedPeriod(normalized));
        }
        else setHealthFailed(true);
      })
      .catch(() => {
        if (!cancelled) setHealthFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [id, isAdmin, healthRun]);
  const recentReports = statuses
    .filter((r) => (r.status === "reported" || r.status === "with_errors") && typeof r.period === "string")
    .sort((a, b) => (a.period < b.period ? 1 : -1))
    .slice(0, 3);

  // Miembros y conexiones: cada tarjeta carga por su cuenta; si una falla no bloquea la ficha ni a las demás.
  const membersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const res = await fetch(LIST_USERS_URL, { credentials: "include" });
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar usuarios");
      const data = await res.json();
      return (data.users ?? []) as UserRow[];
    },
    enabled: !!id && isAdmin,
  });
  const connectionsQuery = useQuery({
    queryKey: ["admin-all-connections"],
    queryFn: async () => {
      const res = await fetch(LIST_ALL_CONNECTIONS_URL, { credentials: "include" });
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar conexiones");
      const data = await res.json();
      return (data.connections ?? []) as AdminConnection[];
    },
    enabled: !!id && isAdmin,
  });
  const activeMembers = (membersQuery.data ?? []).filter((u) => u.company_id === id && u.is_active).length;
  const activeConnections = (connectionsQuery.data ?? []).filter((c) => c.company_id === id && c.status === "connected").length;
  const monthLabel = (period: string) => `${periodName(period)} ${period.split("-")[0]}`;
  const latestLoadedLabel = latestLoaded ? monthLabel(latestLoaded.period) : null;
  // Mes siguiente al último con datos: solo se muestra si hay un dato real y es anterior al último mes cerrado.
  const gapSince = (() => {
    if (latestLoaded?.status !== "reported" || latestLoaded.period >= lastCompletePeriod()) return null;
    const [y, m] = latestLoaded.period.split("-").map(Number);
    const next = new Date(y, m, 1);
    return monthLabel(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`);
  })();

  // Detalles editables (Fase 3, backend confirmado 2026-09-21, Bloque 1).
  const [editStage, setEditStage] = useState<Stage | "">("");
  const [editModel, setEditModel] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);
  // Error de guardado en línea: lo escrito se conserva y se puede reintentar.
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveErrorRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    if (saveError) saveErrorRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [saveError]);
  useEffect(() => {
    if (!startup) return;
    setEditStage(startup.stage ?? "");
    setEditModel(startup.business_model ?? "");
    setEditNotes(startup.internal_notes ?? "");
  }, [startup]);

  const saveDetails = async () => {
    if (!id || savingDetails) return;
    setSavingDetails(true);
    setSaveError(null);
    try {
      const res = await fetch(MANAGE_COMPANIES_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: id,
          stage: editStage || undefined,
          // Un valor heredado que no se tocó se reenvía tal cual; solo cambia si el admin eligió otra opción.
          business_model: editModel === (startup?.business_model ?? "") ? (startup?.business_model ?? null) : editModel || null,
          internal_notes: editNotes.trim() || null,
        }),
      });
      const failure = await gatewayFailureMessage(res, "guardar los detalles");
      if (failure) {
        setSaveError(failure);
        return;
      }
      toast.success("Detalles actualizados");
      await profileQuery.refetch();
    } catch {
      setSaveError(GATEWAY_NETWORK_MESSAGE("guardar los detalles"));
    } finally {
      setSavingDetails(false);
    }
  };

  // `?block=plan` baja y enfoca la tarjeta del plan cuando la ficha ya tiene su altura final.
  useSectionAnchor(["plan"], planLoaded && (latestLoaded !== undefined || healthFailed));

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="page-container">
        <BackLink to={back.to} label={back.label} className="mb-6" />

        {loadingStartup ? (
          <LoadingCard lines={4} />
        ) : !startup ? (
          <LoadError
            what="esta startup"
            status={errorStatus(profileQuery.error)}
            onRetry={() => void profileQuery.refetch()}
            forbiddenHint="Solo un admin puede verla."
          />
        ) : (
          <>
            <PageHeader
              title={startup.name}
              subtitle={
                <span className="inline-flex items-center gap-3">
                  <StageBadge stage={startup.stage} />
                  {startup.business_model && <span>{businessModelLabel(startup.business_model)}</span>}
                  {startup.industry && (
                    <>
                      <span>·</span>
                      <span>{startup.industry}</span>
                    </>
                  )}
                </span>
              }
            />

            <div className="space-y-5">
              <div className="space-y-5">
                <Card title="Salud de la cuenta">
                  {healthFailed ? (
                    <CardMessage tone="error" onRetry={() => setHealthRun((n) => n + 1)}>
                      No pudimos revisar sus datos.
                    </CardMessage>
                  ) : (
                    <div>
                      <p className="text-xs text-text-secondary">Datos cargados</p>
                      <div className="text-base mt-2 space-y-1">
                        {latestLoaded === undefined && <LoadingState variant="inline" />}
                        {latestLoaded?.status === "reported" && <p>Último mes con datos: {latestLoadedLabel}</p>}
                        {gapSince && <p className="text-text-secondary">Sin datos desde {gapSince}.</p>}
                        {latestLoaded?.status === "with_errors" && (
                          <p>
                            <Badge variant="danger">Con errores</Badge> {latestLoadedLabel} tiene errores de importación.{" "}
                            <Link
                              className="underline"
                              to={`/admin/financial-data?company=${encodeURIComponent(id ?? "")}&period=${latestLoaded.period}`}
                            >
                              Ver el historial
                            </Link>
                          </p>
                        )}
                        {latestLoaded === null && <p className="text-text-secondary">Todavía no cargó datos. Los carga la startup desde Fuentes de datos.</p>}
                      </div>
                      <p className="text-xs text-text-secondary mt-2">
                        Solo mira los datos cargados. No dice si la startup compartió su Reporte ni si cumple lo que pide su fondo.
                      </p>
                    </div>
                  )}
                </Card>

                <Card title="Miembros">
                  {membersQuery.isLoading ? (
                    <LoadingState variant="inline" />
                  ) : membersQuery.isError ? (
                    <CardMessage tone="error" onRetry={() => void membersQuery.refetch()}>
                      No pudimos cargar los miembros.
                    </CardMessage>
                  ) : (
                    <div className="text-base space-y-2">
                      {activeMembers === 0 ? (
                        <p className="text-text-secondary">Esta startup no tiene miembros activos.</p>
                      ) : (
                        <p>{activeMembers} {activeMembers === 1 ? "miembro activo" : "miembros activos"}</p>
                      )}
                      <ActionLink asChild className="min-h-btn-sm">
                        <Link to={`/admin/users?company=${encodeURIComponent(id ?? "")}`}>Ver miembros</Link>
                      </ActionLink>
                    </div>
                  )}
                </Card>

                <Card title="Conexiones">
                  {connectionsQuery.isLoading ? (
                    <LoadingState variant="inline" />
                  ) : connectionsQuery.isError ? (
                    <CardMessage tone="error" onRetry={() => void connectionsQuery.refetch()}>
                      No pudimos cargar las conexiones.
                    </CardMessage>
                  ) : (
                    <div className="text-base space-y-2">
                      {activeConnections === 0 ? (
                        <p className="text-text-secondary">Esta startup no tiene conexiones activas con fondos.</p>
                      ) : (
                        <p>{activeConnections} {activeConnections === 1 ? "conexión activa" : "conexiones activas"}</p>
                      )}
                      <ActionLink asChild className="min-h-btn-sm">
                        <Link to={`/admin/connections?company=${encodeURIComponent(id ?? "")}`}>Ver conexiones</Link>
                      </ActionLink>
                    </div>
                  )}
                </Card>

                <Card title="Últimos reportes">
                  {healthFailed ? (
                    <CardMessage tone="error" onRetry={() => setHealthRun((n) => n + 1)}>
                      No pudimos cargar los reportes.
                    </CardMessage>
                  ) : latestLoaded === undefined ? (
                    <LoadingState variant="inline" />
                  ) : recentReports.length === 0 ? (
                    <CardMessage tone="empty">Todavía no cargó datos.</CardMessage>
                  ) : (
                    <ul className="text-base space-y-1">
                      {recentReports.map((r) => (
                        <li key={r.period} className="flex items-center gap-3">
                          <span>{monthLabel(r.period)}</span>
                          <Badge variant={r.status === "with_errors" ? "danger" : "success"}>{r.status === "with_errors" ? "Con errores" : "Reportado"}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <div id={sectionAnchorDomId("plan")} tabIndex={-1} className="scroll-mt-header rounded-card outline-none focus-visible:shadow-focus">
                  <Card>
                    {id && <CompanyPlanPanel companyId={id} companyName={startup.name} onLoaded={onPlanLoaded} />}
                  </Card>
                </div>

                <Card title="Detalles">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="startup-stage">Etapa</Label>
                      <Select value={editStage} onValueChange={(v: Stage) => setEditStage(v)}>
                        <SelectTrigger id="startup-stage" className="mt-2 h-control-touch"><SelectValue placeholder="Elegir…" /></SelectTrigger>
                        <SelectContent>
                          {(Object.keys(STAGE_LABELS) as Stage[]).map((s) => (
                            <SelectItem key={s} value={s}>{STAGE_LABELS[s]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="startup-business-model">Modelo de negocio</Label>
                      <div className="mt-2">
                        <ListSelect id="startup-business-model" value={editModel} onChange={setEditModel} options={BUSINESS_MODELS} placeholder="Elegir…" />
                      </div>
                    </div>
                  </div>
                  <TextAreaField
                    label={
                      <>
                        Notas internas <span className="text-text-secondary">solo visible para el equipo <BrandName /></span>
                      </>
                    }
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    rows={4}
                    placeholder="Contexto interno sobre esta cuenta…"
                  />
                  {saveError && (
                    <p ref={saveErrorRef} role="alert" className="flex items-start gap-2 text-base text-danger">
                      <AlertCircle className={`mt-1 ${iconStyles.icon}`} aria-hidden="true" />
                      <span>{saveError}</span>
                    </p>
                  )}
                  <div className="flex justify-end">
                    <Button variant="primary" onClick={saveDetails} disabled={savingDetails}>
                      {savingDetails ? "Guardando…" : "Guardar"}
                    </Button>
                  </div>
                </Card>
              </div>

            </div>
          </>
        )}
      </div>

    </AppLayout>
  );
}
