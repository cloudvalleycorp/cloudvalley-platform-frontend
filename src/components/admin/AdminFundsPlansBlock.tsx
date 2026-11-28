import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { FormField } from "@/components/FormField";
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
      title="Fondos y seats"
      description="Tope de startups conectadas, vigencia y seats disponibles de cada fondo. Los cambios piden motivo y quedan registrados."
    >
      {query.isLoading ? (
        <LoadingCard lines={4} />
      ) : query.isError || !query.data ? (
        <LoadError what="los planes de los fondos" status={errorStatus(query.error)} onRetry={() => void query.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : query.data.items.length === 0 ? (
        <EmptyState icon={Building2} title="Todavía no hay fondos." bordered={false} className="p-8" />
      ) : (
        <>
          {query.data.truncated && (
            <p role="status" className="mb-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
              La lista se cortó en las primeras 1.000 filas. Busca el fondo en su ficha para ver el resto.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Fondos, tope de conexiones, vigencia y seats</caption>
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-4 font-normal">Fondo</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Conectadas</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Vigencia</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Seats</th>
                  <th scope="col" className="py-2 font-normal"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((f) => {
                  const plan = f.fund_plan;
                  const exp = expiryText(plan);
                  return (
                    <tr key={f.fund_id} className="border-t border-border align-top">
                      <th scope="row" className="py-2.5 pr-4 text-left font-medium text-foreground">
                        {f.name}
                        {!f.is_active && <span className="ml-2 text-xs font-normal text-muted-foreground">Inactivo</span>}
                      </th>
                      <td className="py-2.5 pr-4 text-foreground">
                        {plan ? capText(plan) : "Sin plan"}
                        {plan && <span className="block text-xs text-muted-foreground">{plan.reserved_invites_count ?? 0} reservada(s), {plan.available ?? 0} libre(s)</span>}
                      </td>
                      <td className="py-2.5 pr-4 text-foreground">
                        {exp.text}
                        {exp.flag && (
                          <span className="ml-2 inline-block rounded-full border border-border bg-surface px-2 py-0.5 text-xs text-foreground" data-testid={`expiry-flag-${f.fund_id}`}>
                            {exp.flag === "expired" ? "Vencido" : "Por vencer"}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-foreground">{seatsText(plan)}</td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => setEditing(f)} aria-label={`Editar el plan de ${f.name}`}>
                            <Pencil size={14} aria-hidden="true" /> {plan ? "Editar" : "Cargar"}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setRevoking(f)} aria-label={`Revocar un seat de ${f.name}`}>
                            Revocar seat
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
      idPrefix="revoke-seat"
      title={`Revocar un seat de ${fund.name}`}
      description="El seat se cierra aunque no haya terminado el período mínimo. El seat vuelve a estar disponible para el fondo y la startup pierde el Premium que daba. Queda registrado con tu motivo."
      submitLabel="Revocar seat"
      submitVariant="destructive"
      onClose={onClose}
      onSubmit={async (reason) => {
        if (!companyId) return "Elige el seat que quieres revocar.";
        const result = await postManagePlans({ action: "revoke_seat", fund_id: fund.fund_id, company_id: companyId, reason });
        if (result.status === 401) redirectToLogin();
        if (!result.ok) return result.message;
        toast.success(`Seat de ${nameOf(companyId)} revocado.`);
        await onDone();
        onClose();
        return null;
      }}
    >
      {seatsQ.isLoading ? (
        <p className="text-sm text-muted-foreground" role="status">Cargando los seats del fondo…</p>
      ) : seatsQ.isError ? (
        <p role="alert" className="text-sm text-destructive-dark">
          No pudimos cargar los seats del fondo. Cierra y vuelve a abrir para reintentar.
        </p>
      ) : (seatsQ.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">Este fondo no tiene seats activos.</p>
      ) : (
        <FormField
          label="Seat"
          htmlFor="revoke-seat-company"
          helpText={selected?.min_until ? `Período mínimo hasta el ${formatPlanDate(selected.min_until) ?? selected.min_until} (UTC).` : undefined}
        >
          <select
            id="revoke-seat-company"
            value={companyId}
            onChange={(e) => setCompanyId(e.target.value)}
            className="block w-full h-11 rounded-md border border-border bg-background px-3 text-sm"
          >
            <option value="">Elegir startup…</option>
            {(seatsQ.data ?? []).map((s) => (
              <option key={s.company_id} value={s.company_id}>
                {nameOf(s.company_id)}
              </option>
            ))}
          </select>
        </FormField>
      )}
    </ReasonDialog>
  );
}
