import type { ReactNode } from "react";
import { Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sectionAnchorDomId } from "@/hooks/useSectionAnchor";

/** Enlace al bloque: solo la ruta actual con `?bloque=<id>` (sin otros params ni hash). */
export function blockUrl(id: string): string {
  return `${window.location.origin}${window.location.pathname}?bloque=${encodeURIComponent(id)}`;
}

/**
 * Bloque de pantalla con ancla estable (`?bloque=<id>`, ver `useSectionAnchor`): enfocable por programa y con un botón
 * para copiar el enlace directo al bloque en el slot de acción de su encabezado.
 * Si `children` es una función, recibe el botón para ponerlo en el encabezado propio del contenido; si no, el bloque pinta el encabezado.
 */
export function AnchorBlock({ id, label, children, className }: { id: string; label: string; children: ReactNode | ((action: ReactNode) => ReactNode); className?: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(blockUrl(id));
      toast.success("Enlace copiado.");
    } catch {
      toast.error("No pudimos copiar el enlace. Selecciónalo y cópialo a mano.");
    }
  };
  const action = (
    <Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground" onClick={() => void copy()} aria-label={`Copiar enlace a este bloque: ${label}`} title="Copiar enlace a este bloque">
      <Link2 size={14} aria-hidden="true" />
    </Button>
  );
  return (
    <div id={sectionAnchorDomId(id)} tabIndex={-1} aria-label={label} role="group" className={`scroll-mt-20 outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg ${className ?? ""}`} data-testid={`bloque-${id}`}>
      {typeof children === "function" ? (
        children(action)
      ) : (
        <>
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-medium text-foreground">{label}</h2>
            {action}
          </div>
          {children}
        </>
      )}
    </div>
  );
}
