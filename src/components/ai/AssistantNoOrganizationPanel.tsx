import { Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NoOrganizationActions } from "@/components/NoOrganizationActions";
import { cn } from "@/lib/utils";
import { entityWords } from "@/lib/membership";

/**
 * Asistente de quien todavía no forma parte de una startup o un fondo (D106). No monta
 * `PlatformAgentPanel` ni `usePlatformAgent`: sin organización no hay datos sobre los que trabajar
 * y no se hace ninguna petición al backend.
 */
export function AssistantNoOrganizationPanel({
  open,
  onOpenChange,
  role,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: "user" | "investor";
}) {
  const w = entityWords(role === "investor");
  return (
    <aside
      aria-label="Asistente"
      aria-hidden={!open}
      {...(open ? {} : { inert: "" })}
      className={cn(
        "fixed top-header bottom-0 right-0 z-assistant flex w-full flex-col gap-0 border-l border-border bg-bg transition-transform duration-200 motion-reduce:transition-none sm:w-assistant sm:max-w-assistant",
        open ? "translate-x-0 shadow-float" : "translate-x-full pointer-events-none",
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Sparkles size={16} className="text-text" aria-hidden="true" />
          Asistente
        </h2>
        <Button variant="ghost" size="sm" aria-label="Cerrar Asistente" onClick={() => onOpenChange(false)}>
          <X size={14} aria-hidden="true" />
        </Button>
      </div>
      <div className="space-y-4 px-6 py-5">
        <p className="text-base text-text">
          El Asistente trabaja con los datos de {w.a} {w.noun}. Para usarlo, únete a {w.a} {w.noun} con un código o, si tu
          cuenta lo permite, crea {w.a} {w.noun} {w.own}. Si necesitas ayuda, escríbenos.
        </p>
        <NoOrganizationActions role={role} onNavigate={() => onOpenChange(false)} />
      </div>
    </aside>
  );
}
