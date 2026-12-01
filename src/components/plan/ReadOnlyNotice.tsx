import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { planContactMailto, startupPlanSubject } from "@/lib/plans";
import { dismissReadOnlyNotice, useReadOnlyState } from "@/lib/readOnly";
import { withBrand } from "@/components/brand/BrandName";

/**
 * Aviso global del 403 `plan_read_only` (spec 6.7). Se abre una vez por rechazo, no cierra la sesión ni navega: lo que la persona
 * tenía en pantalla sigue ahí. Al abrirse vuelve a pedir `my-plan`, para que el banner y los botones reflejen el estado real.
 */
export function ReadOnlyNotice() {
  const { role, is_owner, company_name } = useAuth();
  const { noticeOpen } = useReadOnlyState();
  const qc = useQueryClient();

  useEffect(() => {
    if (noticeOpen) void qc.invalidateQueries({ queryKey: ["my-plan"] });
  }, [noticeOpen, qc]);

  return (
    <Dialog open={noticeOpen && role === "user"} onOpenChange={(o) => !o && dismissReadOnlyNotice()}>
      <DialogContent className="sm:max-w-surface-md">
        <DialogHeader>
          <DialogTitle>Tu startup está en solo lectura</DialogTitle>
          <DialogDescription>
            No pudimos guardar este cambio. Lo que ya has cargado sigue ahí y puedes seguir viéndolo y descargándolo. Lo que tienes en pantalla no se pierde.
          </DialogDescription>
        </DialogHeader>
        <p className="text-base text-text">
          {withBrand(is_owner
            ? "Para volver a cargar datos, pide un plan al equipo de CloudValley o conéctate con un fondo."
            : "Pídele al dueño de tu startup que hable con el equipo de CloudValley o que la conecte con un fondo.")}
        </p>
        <DialogFooter className="gap-2 sm:gap-2">
          {is_owner && (
            <>
              <Button asChild variant="outline" className="min-h-control-touch">
                <a href={planContactMailto(startupPlanSubject(company_name))}>
                  <Mail size={14} aria-hidden="true" /> Hablar con el equipo
                </a>
              </Button>
              <Button asChild variant="outline" className="min-h-control-touch">
                <Link to="/conexiones" onClick={dismissReadOnlyNotice}>
                  Conectarme con un fondo
                </Link>
              </Button>
            </>
          )}
          <Button className="min-h-control-touch" onClick={dismissReadOnlyNotice}>
            Entendido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
