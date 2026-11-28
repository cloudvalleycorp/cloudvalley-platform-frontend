import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { ChevronDown, Mail } from "lucide-react";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { AppLayout } from "@/components/AppLayout";
import { LoadingState } from "@/components/LoadingState";
import { LoadingCard } from "@/components/LoadingCard";
import { LoadError } from "@/components/LoadError";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { ContactAddress } from "@/components/plan/ContactAddress";
import { IncludedFeatures, PremiumValueHero, StaysYours } from "@/components/plan/PremiumValue";
import { FundPlanCard } from "@/components/investor/FundPlanCard";
import { NoOrganizationActions } from "@/components/NoOrganizationActions";
import { entityWords } from "@/lib/membership";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAuth } from "@/contexts/AuthContext";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { errorStatus } from "@/lib/loadError";
import { AiUsageMeter } from "@/components/plan/AiUsageMeter";
import { StorageMeter } from "@/components/plan/StorageMeter";
import {
  PREMIUM_CONTACT_CLOSING,
  PREMIUM_CONTACT_CTA,
  MEMBER_MANAGED_BY_OWNER,
  describeStartupPlan,
} from "@/lib/planCopy";
import { storagePlanValues } from "@/lib/storageLimits";
import { premiumInterestSubject, planContactMailto, startupPlanSubject, useMyPlanQuery } from "@/lib/plans";
import { originFromNavState, trackPlanInterest } from "@/lib/planAnalytics";

// "Tu plan" (D90, D101): informa y deriva. Sin precios, sin "Comprar" ni "Subir de plan", sin cuenta regresiva.
// La ruta es una sola; el contenido depende del rol. Startup (dueño y miembro): su plan y Premium.
// Fondo (dueño y miembro): plan, vigencia, cupos y uso de IA. El admin no tiene "Tu plan".
// El servidor decide el plan; acá solo se muestra.
export default function Plan() {
  const { user, loading, role, company_id, fund_id } = useAuth();
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  // D106: el plan es de la startup o del fondo. Sin organización no se pide get-plan: se explica y se ofrecen salidas.
  if ((role === "user" && !company_id) || (role === "investor" && !fund_id)) {
    return (
      <AppLayout>
        <NoOrganizationPlan role={role} />
      </AppLayout>
    );
  }
  if (role === "user") {
    return (
      <AppLayout>
        <StartupPlanContent />
      </AppLayout>
    );
  }
  if (role === "investor") {
    return (
      <AppLayout>
        <FundPlanContent />
      </AppLayout>
    );
  }
  // El admin (o un rol desconocido) no tiene "Tu plan": se explica en vez de redirigir en silencio.
  return <WrongRoleScreen area="account" />;
}

/** Plan que rige hoy: un Premium vencido vuelve a Basic. Sin plan o con la verificación caída no se supone ninguno. */
function effectiveTier(plan: { tier: "basic" | "premium" | null; state: string }): "basic" | "premium" | null {
  if (plan.state === "check_failed" || plan.tier === null) return null;
  return plan.tier === "premium" && plan.state !== "expired" ? "premium" : "basic";
}

function PageShell({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-12">
      <PageHeader title="Tu plan" subtitle={subtitle} />
      {children}
    </div>
  );
}

function NoOrganizationPlan({ role }: { role: "user" | "investor" }) {
  const w = entityWords(role === "investor");
  return (
    <PageShell subtitle={`Qué incluye el plan ${w.ofThe} ${w.noun} y hasta cuándo.`}>
      <SectionCard title={`Todavía no formas parte de ${w.a} ${w.noun}`}>
        <p className="max-w-prose text-sm text-foreground">
          El plan es {w.ofThe} {w.noun}, no de tu cuenta. Todavía no formas parte de {w.a} {w.noun}.
        </p>
        <div className="mt-4">
          <NoOrganizationActions role={role} />
        </div>
      </SectionCard>
    </PageShell>
  );
}

function FundPlanContent() {
  return (
    <PageShell subtitle="La vigencia de tu plan, tus lugares para startups y tu uso de IA.">
      <FundPlanCard />
    </PageShell>
  );
}

function StartupPlanContent() {
  const { company_name } = useAuth();
  const location = useLocation();
  const query = useMyPlanQuery(true);
  useUnauthorizedRedirect(errorStatus(query.error));

  let content;
  if (query.isLoading) {
    content = <LoadingCard lines={4} />;
  } else if (query.isError || !query.data?.plan) {
    content = (
      <LoadError
        what="el plan"
        status={errorStatus(query.error)}
        onRetry={() => void query.refetch()}
        forbiddenHint="Solo el equipo de la startup puede ver su plan."
      />
    );
  } else {
    const plan = query.data.plan;
    const view = describeStartupPlan(plan);
    const isOwner = plan.can_manage;
    const showHero = view.showPremiumBlock;
    content = (
      <div className="space-y-6">
        <SectionCard title={view.title}>
          <p className="max-w-prose text-sm text-foreground">{view.body}</p>
          {view.notice && (
            <p className="mt-4 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
              {view.notice}
            </p>
          )}
          {!view.showRetry && (query.data.ai_credits || query.data.storage_state || query.data.limits) && (
            // Consumo del mes y espacio de la propia cuenta, con cifras para el dueño y para el miembro (decisión del dueño).
            <div className="mt-4 space-y-4">
              {query.data.ai_credits && <AiUsageMeter credits={query.data.ai_credits} audience={isOwner ? "owner" : "member"} data-testid="ai-usage" />}
              <StorageMeter plan={query.data} />
            </div>
          )}
          {!view.showRetry && (
            // Con el bloque de Premium, el detalle va plegado para no competir con él; sin bloque, abierto.
            <Collapsible defaultOpen={!showHero} className="mt-3">
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-ml-3 text-muted-foreground hover:text-foreground [&[data-state=open]>svg]:rotate-180"
                >
                  Ver detalle del plan
                  <ChevronDown size={14} aria-hidden="true" className="transition-transform duration-200 motion-reduce:transition-none" />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="mt-1 overflow-x-auto">
                  <table className="w-full text-sm">
                    <caption className="sr-only">Resumen del plan</caption>
                    <tbody>
                      <tr className="border-t border-border">
                        <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Estado</th>
                        <td className="py-2.5 text-foreground">{view.stateLabel}</td>
                      </tr>
                      {view.coveredBy && (
                        <tr className="border-t border-border">
                          <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Cubierto por</th>
                          <td className="py-2.5 text-foreground">{view.coveredBy}</td>
                        </tr>
                      )}
                      <tr className="border-t border-border">
                        <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Vigencia</th>
                        <td className="py-2.5 text-foreground">{view.validity}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}
          {view.showRetry && (
            <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => void query.refetch()} disabled={query.isFetching}>
              Reintentar
            </Button>
          )}
        </SectionCard>

        {showHero && (
          <PremiumValueHero>
            <StaysYours />
            <div className="space-y-3">
              <p className="max-w-prose text-sm text-foreground">{isOwner ? PREMIUM_CONTACT_CLOSING.owner : PREMIUM_CONTACT_CLOSING.member}</p>
              {isOwner && (
                <Button asChild>
                  <a
                    href={planContactMailto(premiumInterestSubject(company_name))}
                    onClick={() => trackPlanInterest(view.analyticsState, originFromNavState(location.state))}
                  >
                    <Mail size={14} aria-hidden="true" /> {PREMIUM_CONTACT_CTA}
                  </a>
                </Button>
              )}
            </div>
          </PremiumValueHero>
        )}

        {!view.showRetry && <IncludedFeatures premium={plan.tier === "premium" && plan.state !== "expired"} owner={isOwner} storage={storagePlanValues(query.data, effectiveTier(plan))} />}

        <div className="space-y-3">
          {!showHero &&
            (isOwner ? (
              view.offerContact && (
                <Button asChild variant="outline">
                  <a href={planContactMailto(startupPlanSubject(company_name))}>
                    <Mail size={14} aria-hidden="true" /> Hablar con el equipo
                  </a>
                </Button>
              )
            ) : (
              <p className="text-sm text-foreground">{MEMBER_MANAGED_BY_OWNER}</p>
            ))}
          <ContactAddress label={showHero ? (isOwner ? "También puedes escribirnos a" : "Correo del equipo:") : "Escríbenos a"} />
        </div>
      </div>
    );
  }

  return <PageShell subtitle="Qué incluye el plan de tu startup y hasta cuándo.">{content}</PageShell>;
}
