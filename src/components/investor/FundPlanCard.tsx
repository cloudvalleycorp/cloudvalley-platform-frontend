import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { Button, Card } from "@/components/ds";
import { ASSISTANT_UNVERIFIED } from "@/lib/planCopy";
import { fundAssistantBlockedText } from "@/lib/aiCredits";
import { assistantState } from "@/lib/assistantAvailability";
import { useAuth } from "@/contexts/AuthContext";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { AiUsageMeter } from "@/components/plan/AiUsageMeter";
import { describeFundPlan, fundCauseNotice } from "@/lib/fundPlan";
import { withContactLink } from "@/components/plan/withContactLink";
import { seatsSummary, useFundSeatsQuery } from "@/lib/fundSeats";
import { errorStatus } from "@/lib/loadError";
import { formatPlanDate, planContactMailto, useMyPlanQuery } from "@/lib/plans";
import { Mail } from "lucide-react";
import { Link } from "react-router-dom";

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
    <Card title="Plan de tu fondo">
      {/* Con una causa (cupo lleno, vencido, sin plan) se muestra la causa y no el estado, para no decir lo mismo dos veces. */}
      {view.stateText && (!view.cause || fp.state === "expiring") && <p>{view.stateText}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-base">
          <caption className="sr-only">Vigencia y lugares de tu fondo</caption>
          <tbody>
            <tr className="border-t border-border">
              <th scope="row" className="py-3 pr-4 text-left text-xs font-normal text-text-secondary">Vigencia</th>
              <td className="py-3">{view.validity}</td>
            </tr>
            <tr className="border-t border-border">
              <th scope="row" className="py-3 pr-4 text-left text-xs font-normal text-text-secondary">Startups conectadas</th>
              <td className="py-3">{view.slotsSummary ?? "Sin dato"}</td>
            </tr>
            {/* Sin seats asignados la fila no se muestra: lo que no está disponible no se lista. */}
            {seats.data && seats.data.quota.total > 0 && (
              <tr className="border-t border-border">
                <th scope="row" className="py-3 pr-4 text-left text-xs font-normal text-text-secondary">Cobertura Premium</th>
                <td className="py-3">{seatsSummary(seats.data.quota)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {query.data?.ai_credits && assistantState(query.data.ai_credits, "fund") === "available" && (
        <AiUsageMeter credits={query.data.ai_credits} audience="fund" hideContact={fp.can_manage} data-testid="ai-usage" />
      )}
      {assistantState(query.data?.ai_credits, "fund") === "unavailable" && <p className="text-base text-text-secondary">{fundAssistantBlockedText(query.data?.ai_credits?.state)}</p>}
      {assistantState(query.data?.ai_credits, "fund") === "unverified" && <p className="text-base text-text-secondary">{ASSISTANT_UNVERIFIED}</p>}
      {!view.cause && fp.state !== "check_failed" && (
        <p className="text-base text-text-secondary">
          Conexión con Claude en preparación: podrás consultar lo que las startups comparten con tu fondo.{" "}
          <Link to="/settings?bloque=integraciones" className="hit-target text-text underline underline-offset-2 hover:no-underline">
            Ver en Integraciones
          </Link>
        </p>
      )}
      {view.cause && (
        <p role="status" data-testid="fund-plan-cause" className="rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base">
          {/* Una sola causa, con el contacto como enlace para el dueño y la pista de pedírselo al dueño para el miembro. */}
          {withContactLink(fundCauseNotice(view.cause, { isOwner: fp.can_manage, hasConnections: (fp.connected_count ?? 0) > 0, until: formatPlanDate(fp.plan_valid_until) || null }))}
        </p>
      )}
      {!fp.can_manage && <p className="text-base text-text-secondary">El plan y los lugares los gestiona el dueño de tu fondo.</p>}
      {fp.state === "check_failed" && (
        <div>
          <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
            Reintentar
          </Button>
        </div>
      )}
      {/* Un solo contacto: con una causa el correo ya va en el aviso; sin causa, el botón del dueño. */}
      {fp.can_manage && fp.state !== "check_failed" && !view.cause && (
        <div>
          <Button variant="primary" asChild icon={<Mail aria-hidden="true" />}>
            <a href={planContactMailto(subject)}>Hablar con el equipo</a>
          </Button>
        </div>
      )}
    </Card>
  );
}
