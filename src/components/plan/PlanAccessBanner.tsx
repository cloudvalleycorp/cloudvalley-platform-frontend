import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useReadOnly } from "@/hooks/useReadOnly";
import { daysUntilPlanEnd, formatPlanDate, planContactMailto, startupPlanSubject, useMyPlanQuery, type MyPlan } from "@/lib/plans";
import { setPlanAccess } from "@/lib/readOnly";

// Banner persistente de plan de la startup (spec 6.4 y 6.7). Trato de tú (D104); sin precios ni "gratis".
// Todo sale de `get-plan`; la fecha es la del servidor, mostrada con día exacto y "(UTC)".

/** Días de aviso previo al fin de la prueba. */
export const TRIAL_NOTICE_DAYS = 3;

const READ_ONLY_OWNER_EXIT =
  "Puedes seguir viendo y descargando todo lo que has cargado. Para volver a cargar datos, pide un plan al equipo de CloudValley o conéctate con un fondo.";
export const READ_ONLY_OWNER_TEXT = `Tu startup está en modo de solo lectura. ${READ_ONLY_OWNER_EXIT}`;
export const READ_ONLY_EXPIRED_OWNER_TEXT = `Tu plan venció. ${READ_ONLY_OWNER_EXIT}`;

/** El motivo lo dice el servidor (`read_only_reason`): solo `plan_expired` habla de vencimiento. */
export const readOnlyOwnerText = (reason: string | null) => (reason === "plan_expired" ? READ_ONLY_EXPIRED_OWNER_TEXT : READ_ONLY_OWNER_TEXT);
export const READ_ONLY_MEMBER_TEXT = "Pídele al dueño de tu startup que hable con el equipo de CloudValley o que la conecte con un fondo.";

/** "Tu prueba termina el {fecha} (UTC)." cuando la prueba (Basic sin pagador) vence en 3 días o menos y no hay Basic por conexión. */
export function trialEndingNotice(plan: MyPlan | undefined, now = new Date()): string | null {
  if (!plan || plan.state === "check_failed") return null;
  if (plan.access === "read_only") return null;
  // Con Basic por conexión la startup no pierde nada al terminar la prueba: no se avisa.
  if (plan.basic_via_connection) return null;
  if (plan.tier !== "basic" || plan.payer !== "none") return null;
  const days = daysUntilPlanEnd(plan.valid_until, now);
  const date = formatPlanDate(plan.valid_until);
  if (days === null || !date || days < 0 || days > TRIAL_NOTICE_DAYS) return null;
  return `Tu prueba termina el ${date} (UTC).`;
}

/**
 * Publica `access` de get-plan en el almacén de solo lectura y muestra el banner que corresponda.
 * Solo para `role=user` con startup; una lectura que falla no dice nada (nunca se inventa "solo lectura" ni "vigente").
 */
export function PlanAccessBanner() {
  const { role, company_id, is_owner } = useAuth();
  const applies = role === "user" && !!company_id;
  const query = useMyPlanQuery(applies);
  const plan = query.data?.plan;
  const ro = useReadOnly();

  useEffect(() => {
    if (!applies || !plan) return;
    if (plan.access === "read_only" || plan.access === "active") setPlanAccess(plan.access, plan.read_only_reason ?? null);
  }, [applies, plan]);

  if (!applies) return null;

  if (ro.readOnly) {
    return (
      <div role="status" className="shrink-0 mx-4 sm:mx-8 mt-4 rounded-btn border border-border bg-surface-sidebar px-4 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" data-testid="read-only-banner">
        <p className="text-base text-text max-w-prose">{is_owner ? readOnlyOwnerText(ro.reason) : READ_ONLY_MEMBER_TEXT}</p>
        {is_owner && (
          <div className="flex flex-wrap gap-2 shrink-0">
            <Button asChild size="sm" className="min-h-control-touch">
              <a href={planContactMailto(startupPlanSubject(null))}>
                <Mail size={14} aria-hidden="true" /> Hablar con el equipo
              </a>
            </Button>
            <Button asChild size="sm" variant="outline" className="min-h-control-touch">
              <Link to="/conexiones">Conectarme con un fondo</Link>
            </Button>
          </div>
        )}
      </div>
    );
  }

  const notice = trialEndingNotice(plan);
  if (!notice) return null;
  return (
    <div role="status" className="shrink-0 mx-4 sm:mx-8 mt-4 rounded-btn border border-border bg-surface-sidebar px-4 py-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" data-testid="trial-banner">
      <p className="text-base text-text">{notice}</p>
      <Button asChild size="sm" variant="outline" className="min-h-control-touch shrink-0">
        <Link to="/plan">Ver Tu plan</Link>
      </Button>
    </div>
  );
}
