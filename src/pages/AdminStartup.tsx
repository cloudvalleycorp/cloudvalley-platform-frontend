import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { BackLink } from "@/components/BackLink";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/contexts/AuthContext";
import { StageBadge } from "@/components/StageBadge";
import { LoadingCard } from "@/components/LoadingCard";
import { EmptyState } from "@/components/EmptyState";
import { Badge, Button, Card, TextAreaField, TextField } from "@/components/ds";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { API_BASE_URL } from "@/lib/apiConfig";
import { MANAGE_COMPANIES_URL } from "@/lib/membership";
import { currentPeriod, type ReportStatus } from "@/lib/financialData";
import { handleGatewayError } from "@/lib/adminGateway";
import { toast } from "sonner";
import { Users as UsersIcon } from "lucide-react";
import { LoadingState } from "@/components/LoadingState";
import { CompanyPlanPanel } from "@/components/admin/CompanyPlanPanel";
import { BrandName } from "@/components/brand/BrandName";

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

type UserRow = { user_id: string; is_active: boolean; company_id: string | null };
type ConnectionRow = {
  connection_id: string;
  status: string;
  fund_id: string;
  fund_name: string;
};

export default function AdminStartup() {
  const { id } = useParams();
  const { isAdmin, loading } = useAuth();
  const [startup, setStartup] = useState<CompanyProfile | null>(null);
  const [loadingStartup, setLoadingStartup] = useState(true);

  const loadProfile = () => {
    if (!id || !isAdmin) return;
    setLoadingStartup(true);
    fetch(`${GET_COMPANY_PROFILE_URL}?company_id=${encodeURIComponent(id)}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) =>
        setStartup(
          data
            ? {
                name: data.name,
                stage: data.stage ?? null,
                business_model: data.business_model ?? null,
                industry: data.industry ?? null,
                internal_notes: data.internal_notes ?? null,
              }
            : null
        )
      )
      .finally(() => setLoadingStartup(false));
  };
  useEffect(loadProfile, [id, isAdmin]);

  const [financialStatus, setFinancialStatus] = useState<ReportStatus | null>(null);
  useEffect(() => {
    if (!id || !isAdmin) return;
    const params = new URLSearchParams({ period: currentPeriod(), company_id: id });
    fetch(`${LIST_FINANCIAL_REPORT_STATUS_URL}?${params.toString()}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : { statuses: [] }))
      .then((data) => setFinancialStatus(data?.statuses?.[0]?.status ?? null))
      .catch(() => setFinancialStatus(null));
  }, [id, isAdmin]);

  // Detalles editables (Fase 3, backend confirmado 2026-09-21, Bloque 1).
  const [editStage, setEditStage] = useState<Stage | "">("");
  const [editModel, setEditModel] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);
  useEffect(() => {
    if (!startup) return;
    setEditStage(startup.stage ?? "");
    setEditModel(startup.business_model ?? "");
    setEditNotes(startup.internal_notes ?? "");
  }, [startup]);

  const saveDetails = async () => {
    if (!id) return;
    setSavingDetails(true);
    try {
      const res = await fetch(MANAGE_COMPANIES_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: id,
          stage: editStage || undefined,
          business_model: editModel.trim() || null,
          internal_notes: editNotes.trim() || null,
        }),
      });
      if (await handleGatewayError(res)) return;
      toast.success("Detalles actualizados");
      loadProfile();
    } catch {
      toast.error("No se pudo guardar");
    } finally {
      setSavingDetails(false);
    }
  };

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="page-container">
        <BackLink to="/admin/companies" label="Volver a Startups" className="mb-6" />

        {loadingStartup ? (
          <LoadingCard lines={4} />
        ) : !startup ? (
          <EmptyState
            icon={UsersIcon}
            title="No se pudo cargar esta startup."
            description="Puede que ya no exista o que el enlace esté mal escrito. Vuelve a Startups y ábrela desde la lista."
          />
        ) : (
          <>
            <PageHeader
              title={startup.name}
              subtitle={
                <span className="inline-flex items-center gap-3">
                  <StageBadge stage={startup.stage} />
                  {startup.business_model && <span>{startup.business_model}</span>}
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
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-text-secondary">Datos financieros</p>
                      <p className="text-base mt-2">
                        {financialStatus === "reportado" && <Badge variant="success">Reportado</Badge>}
                        {financialStatus === "con_errores" && <Badge variant="danger">Con errores</Badge>}
                        {financialStatus === "pendiente" && <Badge>Pendiente</Badge>}
                        {!financialStatus && <span className="text-text-secondary">Sin dato</span>}
                      </p>
                    </div>
                  </div>
                </Card>

                <Card>
                  {id && <CompanyPlanPanel companyId={id} companyName={startup.name} />}
                </Card>

                <Card title="Detalles">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="startup-stage">Etapa</Label>
                      <Select value={editStage} onValueChange={(v: Stage) => setEditStage(v)}>
                        <SelectTrigger id="startup-stage" className="mt-2"><SelectValue placeholder="Elegir…" /></SelectTrigger>
                        <SelectContent>
                          {(Object.keys(STAGE_LABELS) as Stage[]).map((s) => (
                            <SelectItem key={s} value={s}>{STAGE_LABELS[s]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <TextField label="Modelo de negocio" value={editModel} onChange={(e) => setEditModel(e.target.value)} placeholder="Ej: SaaS B2B" />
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
