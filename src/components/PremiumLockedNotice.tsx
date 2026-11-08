import { Lock } from "lucide-react";
import { PREMIUM_LOCKED_MESSAGE } from "@/lib/features";
import { cn } from "@/lib/utils";

/** Aviso único para una función premium que la startup no tiene. Va en lugar de la acción, nunca como error rojo. */
export function PremiumLockedNotice({ className }: { className?: string }) {
  return (
    <div role="status" className={cn("flex items-start gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-sm", className)}>
      <Lock size={14} strokeWidth={1.5} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p>{PREMIUM_LOCKED_MESSAGE}</p>
    </div>
  );
}
