import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { SectionCard } from "@/components/SectionCard";
import { ContactAddress } from "@/components/plan/ContactAddress";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { describeAiUsage } from "@/lib/aiCredits";
import { describeFundPlan } from "@/lib/fundPlan";
import { errorStatus } from "@/lib/loadError";
import { planContactMailto, useMyPlanQuery } from "@/lib/plans";
import { Mail } from "lucide-react";

/**
 * Plan del fondo, vigencia, cupos "X de N" e invitaciones reservadas, en registro formal (D86). Lo ven el dueño y el miembro
 * del fondo; solo el dueño actúa. Todo viene de `get-plan`; sin datos de startups.
 * D101: vive en la página "Tu plan" del fondo (`/plan`), no en el inicio ni en Configuración.
 */
export function FundPlanCard() {
  const { fund_name } = useAuth();
  const query = useMyPlanQuery(true);
  useUnauthorizedRedirect(errorStatus(query.error));

  if (query.isLoading) return <LoadingCard lines={3} />;
  const fp = query.data?.fund_plan;
  if (query.isError || !fp) {
    return (
      <LoadError
        what="el plan de su fondo"
        status={errorStatus(query.error)}
        onRetry={() => void query.refetch()}
        forbiddenHint="Si cree que es un error, solicite acceso al dueño de su fondo."
      />
    );
  }

  const view = describeFundPlan(fp);
  const subject = `Plan del fondo: ${fund_name?.trim() || "mi fondo"}`;
  return (
    <SectionCard title="Plan de su fondo">
      <p className="text-sm text-foreground">{view.stateText}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Plan y cupos de su fondo</caption>
          <tbody>
            <tr className="border-t border-border">
              <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-muted-foreground">Plan</th>
              <td className="py-2 text-foreground">{view.planLabel}</td>
            </tr>
            <tr className="border-t border-border">
              <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-muted-foreground">Vigencia</th>
              <td className="py-2 text-foreground">{view.validity}</td>
            </tr>
            <tr className="border-t border-border">
              <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-muted-foreground">Startups conectadas</th>
              <td className="py-2 text-foreground">{view.slotsText ?? "Sin datos de cupos"}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {query.data?.ai_credits && (
        <p className="mt-3 text-sm text-foreground" data-testid="ai-usage">
          {describeAiUsage(query.data.ai_credits, fp.can_manage)}
        </p>
      )}
      {view.cause && (
        <p role="status" className="mt-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
          {view.cause}
        </p>
      )}
      {!fp.can_manage && <p className="mt-3 text-sm text-muted-foreground">Los cupos y el plan los gestiona el dueño de su fondo.</p>}
      {fp.state === "check_failed" && (
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void query.refetch()} disabled={query.isFetching}>
          Reintentar
        </Button>
      )}
      <div className="mt-4 space-y-2">
        {fp.can_manage && fp.state !== "check_failed" && (
          <Button asChild>
            <a href={planContactMailto(subject)}>
              <Mail size={14} aria-hidden="true" /> Comunicarse con CloudValley
            </a>
          </Button>
        )}
        <ContactAddress label="Para ampliar o renovar su plan, escriba a" />
      </div>
    </SectionCard>
  );
}
