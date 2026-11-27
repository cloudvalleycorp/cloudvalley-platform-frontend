import type { ReactNode } from "react";
import { Link2 } from "lucide-react";
import { toast } from "sonner";
import { sectionAnchorDomId } from "@/hooks/useSectionAnchor";

/** Enlace al bloque: solo la ruta actual con `?bloque=<id>` (sin otros params ni hash). */
export function blockUrl(id: string): string {
  return `${window.location.origin}${window.location.pathname}?bloque=${encodeURIComponent(id)}`;
}

/**
 * Bloque de pantalla con ancla estable (`?bloque=<id>`, ver `useSectionAnchor`): enfocable por programa y con un botón
 * para copiar el enlace directo al bloque.
 */
export function AnchorBlock({ id, label, children, className }: { id: string; label: string; children: ReactNode; className?: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(blockUrl(id));
      toast.success("Enlace copiado.");
    } catch {
      toast.error("No pudimos copiar el enlace. Selecciónalo y cópialo a mano.");
    }
  };
  return (
    <div id={sectionAnchorDomId(id)} tabIndex={-1} aria-label={label} role="group" className={`scroll-mt-20 outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg ${className ?? ""}`} data-testid={`bloque-${id}`}>
      <div className="flex justify-end">
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copiar enlace a este bloque: ${label}`}
        title="Copiar enlace a este bloque"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Link2 size={14} aria-hidden="true" />
      </button>
      </div>
      {children}
    </div>
  );
}
