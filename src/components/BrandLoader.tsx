import { cn } from "@/lib/utils";
import { withBrand } from "@/components/brand/BrandName";

// Carga de pantalla o de sección: logo fijo y el texto visible dice qué se carga.
// Sin animación de respiración ni de aparición (revertidas a pedido).
export function BrandLoader({
  size = "md",
  label = "Cargando…",
  className,
}: {
  size?: "md" | "lg";
  label?: string;
  className?: string;
}) {
  return (
    <div role="status" className={cn("flex flex-col items-center justify-center gap-3", className)}>
      <img
        src="/logo.svg"
        alt=""
        aria-hidden="true"
        className={size === "lg" ? "h-12 w-12" : "h-btn-lg w-btn-lg"}
      />
      <span className="text-base text-text-secondary">{withBrand(label)}</span>
    </div>
  );
}
