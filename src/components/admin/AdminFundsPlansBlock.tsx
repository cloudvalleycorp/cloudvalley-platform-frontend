import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Pencil } from "lucide-react";
import { Badge, Button, SelectField } from "@/components/ds";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { ReasonDialog } from "@/components/ReasonDialog";
import { SectionCard } from "@/components/SectionCard";
import { FundPlanDialog, capText, seatsText } from "@/components/admin/FundPlanPanel";
import { API_BASE_URL } from "@/lib/apiConfig";
import { HttpError, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { redirectToLogin } from "@/lib/navigation";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { fetchFundSeats } from "@/lib/adminSignup";
import { daysUntilPlanEnd, fetchAllFundPlans, formatPlanDate, planExpiryAlert, postManagePlans, type AdminFundPlan } from "@/lib/plans";

// Bloque "Fondos y seats" de /admin/plans (spec mvp-planes-seats-y-cobros 5.2, puntos 2 y 4). Solo admin; el servidor autoriza cada escritura.
// La vigencia "vence en menos de 30 días" se calcula aquí a partir de `plan_valid_until`; no reemplaza la decisión del servidor.

const LIST_COMPANIES_URL = `${API_BASE_URL}/list-companies`;

type CompanyOption = { company_id: string; name: string };

function expiryText(plan: AdminFundPlan["fund_plan"]): { text: string; flag: "soon" | "expired" | null } {
  if (!plan) return { text: "Sin dato", flag: null };
  const date = formatPlanDate(plan.plan_valid_until);
  if (!date) return { text: "Sin vencimiento", flag: null };
  const flag = planExpiryAlert(plan.plan_valid_until);
  const days = daysUntilPlanEnd(plan.plan_valid_until);
  if (flag === "expired") return { text: `Venció el ${date}`, flag };
  if (flag === "soon") return { text: `Hasta el ${date} (${days === 0 ? "vence hoy" : days === 1 ? "vence en 1 día" : `vence en ${days} días`})`, flag };
  return { text: `Hasta el ${date}`, flag: null };
}

export function AdminFundsPlansBlock() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ["admin-fund-plans-all"], queryFn: fetchAllFundPlans, staleTime: 60_000, refetchOnWindowFocus: false, retry: retryUnlessClientError });
  const [editing, setEditing] = useState<AdminFundPlan | null>(null);
  const [revoking, setRevoking] = useState<AdminFundPlan | null>(null);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["admin-fund-plans-all"] });
    await qc.invalidateQueries({ queryKey: ["admin-fund-plan"] });
  };

  return (
    <SectionCard
      padding="sm"
      title="Fondos y cobertura Premium"
      description="Tope de startups conectadas, vigencia y cobertura Premium disponible de cada fondo. Los cambios piden motivo y quedan registrados."
    >
      {query.isLoading ? (
        <LoadingCard lines={4} />
      ) : query.isError || !query.data ? (
        <LoadError what="los planes de los fondos" status={errorStatus(query.error)} onRetry={() => void query.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : query.data.items.length === 0 ? (
        <EmptyState icon={Building2} title="Todavía no hay fondos." description="Aquí verás el tope, la vigencia y la cobertura Premium de cada fondo. Crea un fondo para cargar su plan." action={{ label: "Abrir Fondos", onClick: () => navigate("/admin/funds") }} bordered={false} className="p-8" />
      ) : (
        <>
          {query.data.truncated && (
            <p role="status" className="mb-3 rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base">
              La lista se cortó en las primeras 1.000 filas. Busca el fondo en su ficha para ver el resto.
            </p>
          )}
          {/* En teléfono cada fondo se apila (nombre, datos y acciones en una columna) para que "Acciones" no quede fuera de la pantalla.
              Desde sm es la tabla de siempre, con desplazamiento contenido y enfocable por si las columnas no caben. */}
          <div className="relative overflow-x-auto focus-visible:outline-none focus-visible:shadow-focus" role="region" aria-label="Tabla de fondos y planes" tabIndex={0}>
            <table className="w-full text-base max-sm:block" role="table">
              <caption className="sr-only">Fondos, tope de conexiones, vigencia y cobertura Premium</caption>
              <thead className="max-sm:sr-only" role="rowgroup">
                <tr className="text-left text-xs text-text-secondary" role="row">
                  <th scope="col" role="columnheader" className="py-2 pr-4 font-normal">Fondo</th>
                  <th scope="col" role="columnheader" className="py-2 pr-4 font-normal">Conectadas</th>
                  <th scope="col" role="columnheader" className="py-2 pr-4 font-normal">Vigencia</th>
                  <th scope="col" role="columnheader" className="py-2 pr-4 font-normal">Cobertura Premium</th>
                  <th scope="col" role="columnheader" className="py-2 font-normal"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody className="max-sm:block" role="rowgroup">
                {query.data.items.map((f) => {
                  const plan = f.fund_plan;
                  const exp = expiryText(plan);
                  return (
                    <tr key={f.fund_id} className="border-t border-border align-top max-sm:flex max-sm:flex-col max-sm:gap-1 max-sm:py-3" role="row">
                      <th scope="row" role="rowheader" className="py-2 pr-4 text-left font-medium text-text max-sm:block max-sm:py-0">
                        {f.name}
                        {!f.is_active && <span className="ml-2 text-xs font-normal text-text-secondary">Inactivo</span>}
                      </th>
                      <td role="cell" className="py-2 pr-4 text-text max-sm:block max-sm:py-0 max-sm:pr-0">
                        <span className="text-xs text-text-secondary sm:hidden">Conectadas: </span>
                        {plan ? capText(plan) : "Sin plan"}
                        {plan && <span className="block text-xs text-text-secondary">{plan.reserved_invites_count ?? 0} reservada(s), {plan.available ?? 0} libre(s)</span>}
                      </td>
                      <td role="cell" className="py-2 pr-4 text-text max-sm:block max-sm:py-0 max-sm:pr-0">
                        <span className="text-xs text-text-secondary sm:hidden">Vigencia: </span>
                        {exp.text}
                        {exp.flag && (
                          <Badge variant="warning" className="ml-2" data-testid={`expiry-flag-${f.fund_id}`}>
                            {exp.flag === "expired" ? "Vencido" : "Por vencer"}
                          </Badge>
                        )}
                      </td>
                      <td role="cell" className="py-2 pr-4 text-text max-sm:block max-sm:py-0 max-sm:pr-0">
                        <span className="text-xs text-text-secondary sm:hidden">Cobertura Premium: </span>
                        {seatsText(plan)}
                      </td>
                      <td role="cell" className="py-2 max-sm:block max-sm:pb-0">
                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                          <Button size="sm" variant="secondary" onClick={() => setEditing(f)} aria-label={`Editar el plan de ${f.name}`}>
                            <Pencil size={14} aria-hidden="true" /> {plan ? "Editar" : "Cargar"}
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => setRevoking(f)} aria-label={`Quitar cobertura Premium en ${f.name}`}>
                            Quitar cobertura Premium
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {editing && (
        <FundPlanDialog
          fundId={editing.fund_id}
          fundName={editing.name}
          plan={editing.fund_plan}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
            toast.success("Plan del fondo guardado.");
          }}
        />
      )}
      {revoking && <RevokeSeatDialog fund={revoking} onClose={() => setRevoking(null)} onDone={refresh} />}
    </SectionCard>
  );
}

/**
 * Revocar un seat antes del período mínimo (solo admin, con motivo). Los seats activos del fondo salen de `entity=seats`; los nombres de las
 * startups, de la lista de startups. Revocar dos veces es inocuo (200).
 */
function RevokeSeatDialog({ fund, onClose, onDone }: { fund: AdminFundPlan; onClose: () => void; onDone: () => Promise<void> }) {
  const [companyId, setCompanyId] = useState("");
  const seatsQ = useQuery({ queryKey: ["admin-fund-seats", fund.fund_id], queryFn: () => fetchFundSeats(fund.fund_id), retry: retryUnlessClientError });
  const companies = useQuery({
    queryKey: ["admin-companies-options"],
    queryFn: async () => {
      const res = await fetch(LIST_COMPANIES_URL, { credentials: "include" });
      if (!res.ok) throw new HttpError(res.status);
      const data = await res.json();
      return (Array.isArray(data?.companies) ? data.companies : []) as CompanyOption[];
    },
    retry: false,
  });
  const nameOf = (id: string) => companies.data?.find((c) => c.company_id === id)?.name ?? "Startup sin nombre";
  const selected = seatsQ.data?.find((s) => s.company_id === companyId);
  // Sesión vencida: a /login conservando el destino, como FundPlanCard.
  useUnauthorizedRedirect(errorStatus(seatsQ.error) ?? errorStatus(companies.error));

  return (
    <ReasonDialog
      size="narrow"
      idPrefix="revoke-seat"
      title={`Quitar cobertura Premium en ${fund.name}`}
      description="La cobertura Premium se cierra aunque no haya terminado el período mínimo. Vuelve a estar disponible para el fondo y la startup pierde el Premium que daba. Queda registrado con tu motivo."
      submitLabel="Quitar cobertura Premium"
      submitVariant="destructive"
      onClose={onClose}
      onSubmit={async (reason) => {
        if (!companyId) return "Elige la startup a la que quieres quitar la cobertura Premium.";
        const result = await postManagePlans({ action: "revoke_seat", fund_id: fund.fund_id, company_id: companyId, reason });
        if (result.status === 401) redirectToLogin();
        if (!result.ok) return result.message;
        toast.success(`Cobertura Premium de ${nameOf(companyId)} quitada.`);
        await onDone();
        onClose();
        return null;
      }}
    >
      {seatsQ.isLoading ? (
        <p className="text-base text-text-secondary" role="status">Cargando la cobertura Premium del fondo…</p>
      ) : seatsQ.isError ? (
        <p role="alert" className="text-base text-danger">
          No pudimos cargar la cobertura Premium del fondo. Cierra y vuelve a abrir para reintentar.
        </p>
      ) : companies.isLoading ? (
        <p className="text-base text-text-secondary" role="status">Cargando los nombres de las startups…</p>
      ) : companies.isError ? (
        // Sin los nombres, todas las opciones serían indistinguibles en una acción destructiva: no se ofrece elegir.
        <div role="alert" className="flex flex-wrap items-center gap-2 text-base text-danger">
          No pudimos cargar los nombres de las startups, así que no se puede elegir cuál quitar.
          <Button size="sm" variant="secondary" onClick={() => void companies.refetch()}>Reintentar</Button>
        </div>
      ) : (seatsQ.data ?? []).length === 0 ? (
        <p className="text-base text-text-secondary">Este fondo no tiene startups con cobertura Premium. Aparecerán aquí cuando asigne cobertura Premium a una startup.</p>
      ) : (
        <SelectField
          id="revoke-seat-company"
          label="Startup con cobertura Premium"
          hint={selected?.min_until ? `Período mínimo hasta el ${formatPlanDate(selected.min_until) ?? selected.min_until} (UTC).` : undefined}
          value={companyId}
          onChange={(e) => setCompanyId(e.target.value)}
        >
          <option value="">Elegir startup…</option>
          {(seatsQ.data ?? []).map((s) => (
            <option key={s.company_id} value={s.company_id}>
              {nameOf(s.company_id)}
            </option>
          ))}
        </SelectField>
      )}
    </ReasonDialog>
  );
}
