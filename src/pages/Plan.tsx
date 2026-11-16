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
import { HowItWorks, IncludedFeatures, PremiumValueHero, StaysYours } from "@/components/plan/PremiumValue";
import { FundPlanCard } from "@/components/investor/FundPlanCard";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAuth } from "@/contexts/AuthContext";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { errorStatus } from "@/lib/loadError";
import { describeAiUsage } from "@/lib/aiCredits";
import {
  EARLY_ACCESS_CLOSING,
  EARLY_ACCESS_CTA,
  MEMBER_MANAGED_BY_OWNER,
  NO_COST_NOTE,
  describeStartupPlan,
} from "@/lib/planCopy";
import { earlyAccessSubject, planContactMailto, startupPlanSubject, useMyPlanQuery } from "@/lib/plans";
import { originFromNavState, trackPlanInterest } from "@/lib/planAnalytics";

// "Tu plan" (D90, D101): informa y deriva. Sin precios, sin "Comprar" ni "Subir de plan", sin cuenta regresiva.
// La ruta es una sola; el contenido depende del rol. Startup (dueño y miembro): su plan y Premium en desarrollo.
// Fondo (dueño y miembro): plan, vigencia, cupos y uso de IA. El admin no tiene "Tu plan".
// El servidor decide el plan; acá solo se muestra.
export default function Plan() {
  const { user, loading, role } = useAuth();
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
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

function PageShell({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-12">
      <PageHeader title="Tu plan" subtitle={subtitle} />
      {children}
    </div>
  );
}

function FundPlanContent() {
  return (
    <PageShell subtitle="Plan de su fondo, vigencia, cupos de startups conectadas y uso de IA.">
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
        forbiddenHint="Solo las personas de una startup pueden ver su plan."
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
            <p role="status" className="mt-4 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
              {view.notice}
            </p>
          )}
          {!view.showRetry && query.data.ai_credits && (
            // D99: uso de IA del mes. El dueño ve las cifras; quien no es dueño, solo el estado y la renovación.
            <p className="mt-3 text-sm text-muted-foreground" data-testid="ai-usage">
              {describeAiUsage(query.data.ai_credits, isOwner)}
            </p>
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
                      <tr className="border-t border-border">
                        <th scope="row" className="py-2.5 pr-4 text-left text-xs font-normal text-muted-foreground">Cubierto por</th>
                        <td className="py-2.5 text-foreground">{view.coveredBy}</td>
                      </tr>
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
          <>
            <PremiumValueHero />
            <HowItWorks />
            <StaysYours />
          </>
        )}

        {!view.showRetry && <IncludedFeatures premium={plan.tier === "premium" && plan.state !== "expired"} />}

        {showHero ? (
          <SectionCard title={EARLY_ACCESS_CLOSING.title}>
            <div className="space-y-4">
              <p className="max-w-prose text-sm text-foreground">{isOwner ? EARLY_ACCESS_CLOSING.owner : EARLY_ACCESS_CLOSING.member}</p>
              {!isOwner && <p className="text-sm text-muted-foreground">{MEMBER_MANAGED_BY_OWNER}</p>}
              {isOwner && (
                <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">
                  <Button asChild>
                    <a
                      href={planContactMailto(earlyAccessSubject(company_name))}
                      onClick={() => trackPlanInterest(view.analyticsState, originFromNavState(location.state))}
                    >
                      <Mail size={14} aria-hidden="true" /> {EARLY_ACCESS_CTA}
                    </a>
                  </Button>
                  <p className="text-sm text-muted-foreground">{NO_COST_NOTE}</p>
                </div>
              )}
              <ContactAddress label={isOwner ? "También puede escribir a" : "Contacto del equipo:"} />
            </div>
          </SectionCard>
        ) : (
          <SectionCard title="Contacto">
            <div className="space-y-3">
              {isOwner ? (
                view.offerContact && (
                  <Button asChild variant="outline">
                    <a href={planContactMailto(startupPlanSubject(company_name))}>
                      <Mail size={14} aria-hidden="true" /> Hablar con el equipo
                    </a>
                  </Button>
                )
              ) : (
                <p className="text-sm text-foreground">{MEMBER_MANAGED_BY_OWNER}</p>
              )}
              <ContactAddress />
            </div>
          </SectionCard>
        )}
      </div>
    );
  }

  return <PageShell subtitle="Qué incluye la cuenta de su startup y hasta cuándo.">{content}</PageShell>;
}
