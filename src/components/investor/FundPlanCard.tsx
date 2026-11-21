import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { SectionCard } from "@/components/SectionCard";
import { ContactAddress } from "@/components/plan/ContactAddress";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { AiUsageLine } from "@/components/plan/AiUsageLine";
import { describeFundPlan } from "@/lib/fundPlan";
import { seatsSummary, useFundSeatsQuery } from "@/lib/fundSeats";
import { errorStatus } from "@/lib/loadError";
import { planContactMailto, useMyPlanQuery } from "@/lib/plans";
import { Mail } from "lucide-react";

/**
 * Plan del fondo, vigencia, cupos "X de N" e invitaciones reservadas, en trato de tú (D104). Lo ven el dueño y el miembro
 * del fondo; solo el dueño actúa. Todo viene de `get-plan`; sin datos de startups.
 * D101: vive en la página "Tu plan" del fondo (`/plan`), no en el inicio ni en Configuración.
 */
export function FundPlanCard() {
  const { fund_name } = useAuth();
  const query = useMyPlanQuery(true);
  // Los seats son un dato aparte: si no cargan, la fila no se muestra y el resto de la tarjeta sigue igual.
  const seats = useFundSeatsQuery(true);
  useUnauthorizedRedirect(errorStatus(query.error));

  if (query.isLoading) return <LoadingCard lines={3} />;
  const fp = query.data?.fund_plan;
  if (query.isError || !fp) {
    return (
      <LoadError
        what="el plan de tu fondo"
        status={errorStatus(query.error)}
        onRetry={() => void query.refetch()}
        forbiddenHint="Si crees que es un error, pídele acceso al dueño de tu fondo."
      />
    );
  }

  const view = describeFundPlan(fp);
  const subject = `Plan del fondo: ${fund_name?.trim() || "mi fondo"}`;
  return (
    <SectionCard title="Plan de tu fondo">
      {/* Con una causa (cupo lleno, vencido, sin plan) se muestra la causa y no el estado, para no decir lo mismo dos veces. */}
      {(!view.cause || fp.state === "expiring") && <p className="text-sm text-foreground">{view.stateText}</p>}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Vigencia y cupos de tu fondo</caption>
          <tbody>
            <tr className="border-t border-border">
              <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-muted-foreground">Vigencia</th>
              <td className="py-2 text-foreground">{view.validity}</td>
            </tr>
            <tr className="border-t border-border">
              <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-muted-foreground">Startups conectadas</th>
              <td className="py-2 text-foreground">{view.slotsSummary ?? "Sin dato"}</td>
            </tr>
            {seats.data && (
              <tr className="border-t border-border">
                <th scope="row" className="py-2 pr-4 text-left text-xs font-normal text-muted-foreground">Seats Premium</th>
                <td className="py-2 text-foreground">{seatsSummary(seats.data.quota)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {query.data?.ai_credits && (
        <AiUsageLine credits={query.data.ai_credits} showNumbers={fp.can_manage} className="mt-3 text-sm text-foreground" data-testid="ai-usage" />
      )}
      {view.cause && (
        <p role="status" className="mt-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
          {view.cause}
        </p>
      )}
      {!fp.can_manage && <p className="mt-3 text-sm text-muted-foreground">El plan y los cupos los gestiona el dueño de tu fondo.</p>}
      {fp.state === "check_failed" && (
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void query.refetch()} disabled={query.isFetching}>
          Reintentar
        </Button>
      )}
      <div className="mt-4 space-y-2">
        {fp.can_manage && fp.state !== "check_failed" && (
          <Button asChild>
            <a href={planContactMailto(subject)}>
              <Mail size={14} aria-hidden="true" /> Hablar con el equipo
            </a>
          </Button>
        )}
        <ContactAddress label={fp.can_manage ? "Para ampliar cupos o renovar tu plan, escríbenos a" : "Correo del equipo:"} />
      </div>
    </SectionCard>
  );
}
