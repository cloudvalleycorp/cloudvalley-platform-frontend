import { Link, useInRouterContext } from "react-router-dom";
import { Lock } from "lucide-react";
import { PREMIUM_LOCKED_MESSAGE } from "@/lib/features";
import { PREMIUM_NOTICE_NAV_STATE } from "@/lib/planAnalytics";
import { cn } from "@/lib/utils";

/**
 * Aviso único para una función premium que la startup no tiene. Va en lugar de la acción, nunca como error rojo.
 * Solo se muestra en pantallas de startup; el enlace lleva a "Tu plan" marcando el origen para la analítica anónima
 * (estado de navegación, no la URL).
 */
export function PremiumLockedNotice({ className }: { className?: string }) {
  const inRouter = useInRouterContext();
  return (
    <div role="status" className={cn("flex items-start gap-2 rounded-btn border border-border bg-surface-sidebar px-4 py-3 text-base", className)}>
      <Lock size={14} strokeWidth={1.5} className="mt-1 shrink-0 text-text-secondary" aria-hidden="true" />
      <p>
        {PREMIUM_LOCKED_MESSAGE}
        {inRouter && (
          <>
            {" "}
            <Link
              to="/plan"
              state={PREMIUM_NOTICE_NAV_STATE}
              className="inline-flex min-h-control-touch items-center text-text underline underline-offset-4 sm:min-h-0"
            >
              Ver tu plan
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
