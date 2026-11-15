import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { AppLayout } from "@/components/AppLayout";
import { LoadingState } from "@/components/LoadingState";
import { LoadingCard } from "@/components/LoadingCard";
import { LoadError } from "@/components/LoadError";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { ContactAddress } from "@/components/plan/ContactAddress";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { errorStatus } from "@/lib/loadError";
import { describeAiUsage } from "@/lib/aiCredits";
import { MEMBER_MANAGED_BY_OWNER, PREMIUM_ADDS, describeStartupPlan } from "@/lib/planCopy";
import { planContactMailto, startupPlanSubject, useMyPlanQuery } from "@/lib/plans";
import { Mail } from "lucide-react";

// "Tu plan" (D90): informa y deriva. Sin precios, sin "Comprar" ni "Subir de plan", sin cuenta regresiva.
// Solo startups (dueño y miembro): el servidor decide qué plan tiene; acá solo se muestra.
export default function Plan() {
  const { user, loading, role } = useAuth();
  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  // El fondo y el admin no tienen "Tu plan": se explica en vez de redirigir en silencio.
  if (role !== "user") return <WrongRoleScreen area="startup" />;
  return (
    <AppLayout>
      <PlanContent />
    </AppLayout>
  );
}

const FEATURES: { name: string; basic: boolean; premium: boolean }[] = [
  { name: "Data Room", basic: true, premium: true },
  { name: "Reporting", basic: true, premium: true },
  { name: "Roadmap", basic: true, premium: true },
  { name: "Asistente", basic: true, premium: true },
  { name: "Carga manual", basic: true, premium: true },
  { name: "Lectura de planillas y archivos", basic: false, premium: true },
];

function PlanContent() {
  const { company_name } = useAuth();
  const query = useMyPlanQuery(true);
  useUnauthorizedRedirect(errorStatus(query.error));

  let content;
  if (query.isLoading) {
    content = <LoadingCard lines={4} />;
  } else if (query.isError || !query.data?.plan) {
    content = (
      <LoadError
        what="tu plan"
        status={errorStatus(query.error)}
        onRetry={() => void query.refetch()}
        forbiddenHint="Solo las personas de una startup pueden ver su plan."
      />
    );
  } else {
    const plan = query.data.plan;
    const view = describeStartupPlan(plan);
    content = (
      <div className="space-y-6">
        <SectionCard title={view.title}>
          <p className="text-sm text-foreground">{view.body}</p>
          {view.notice && (
            <p role="status" className="mt-4 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
              {view.notice}
            </p>
          )}
          {!view.showRetry && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Resumen de tu plan</caption>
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
          )}
          {!view.showRetry && query.data.ai_credits && (
            // D99: uso de IA del mes. El dueño ve las cifras; quien no es dueño, solo el estado y la renovación.
            <p className="mt-4 text-sm text-foreground" data-testid="ai-usage">
              {describeAiUsage(query.data.ai_credits, plan.can_manage)}
            </p>
          )}
          {view.showRetry && (
            <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => void query.refetch()} disabled={query.isFetching}>
              Reintentar
            </Button>
          )}
        </SectionCard>

        {!view.showRetry && (
          <SectionCard title="Qué incluye cada plan">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Funciones de cada plan</caption>
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-4 text-left font-normal">Función</th>
                    <th scope="col" className="py-2 pr-4 text-left font-normal">Basic</th>
                    <th scope="col" className="py-2 text-left font-normal">Premium</th>
                  </tr>
                </thead>
                <tbody>
                  {FEATURES.map((f) => (
                    <tr key={f.name} className="border-t border-border">
                      <th scope="row" className="py-2.5 pr-4 text-left font-normal text-foreground">{f.name}</th>
                      <td className="py-2.5 pr-4 text-foreground">{f.basic ? "Incluido" : "No incluido"}</td>
                      <td className="py-2.5 text-foreground">{f.premium ? "Incluido" : "No incluido"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )}

        {view.showPremiumBlock && (
          <SectionCard title="Qué suma Premium">
            <p className="text-sm text-foreground">{PREMIUM_ADDS}</p>
          </SectionCard>
        )}

        <SectionCard title="Contacto">
          <div className="space-y-3">
            {plan.can_manage ? (
              view.offerContact && (
                <Button asChild>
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
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-8 py-12">
      <PageHeader title="Tu plan" subtitle="Qué incluye tu cuenta y hasta cuándo." />
      {content}
    </div>
  );
}
