import { ReactNode, useLayoutEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const BUSY_CLASS = "aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

export function ConfirmationDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  variant = "default",
  onConfirm,
  busy = false,
  busyLabel = "Procesando…",
  onCloseAutoFocus,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "destructive";
  onConfirm: () => void;
  busy?: boolean;
  /**
   * Rótulo del botón de confirmar mientras `busy` (R-13): nombra el paso en curso ("Desconectando…").
   * Por defecto "Procesando…", como antes.
   */
  busyLabel?: string;
  /**
   * Contenido de bloque entre el encabezado y el pie (R-13): casilla, nota, enlace o región `aria-live`.
   * Va FUERA de `description`, que sigue siendo solo el texto que lee `aria-describedby`.
   * Sin `children` no se agrega ningún nodo: los usos actuales quedan iguales.
   */
  children?: ReactNode;
  /** Al cerrar, Radix devuelve el foco al disparador; si ya no existe cae en body. Permite elegir a dónde vuelve. */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const hasBody = children !== undefined && children !== null && children !== false;
  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const [bodyScrolls, setBodyScrolls] = useState(false);
  // Solo si el cuerpo desborda entra en el orden de tabulación: así se puede desplazar con teclado (Safari no enfoca solo).
  useLayoutEffect(() => {
    const el = bodyEl;
    if (!el) return;
    const measure = () => setBodyScrolls(el.scrollHeight > el.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bodyEl, children]);
  return (
    // Con una acción en curso no se cierra (Escape o clic fuera): si no, la persona pierde de vista el resultado.
    <AlertDialog open={open} onOpenChange={(next) => (busy && !next ? undefined : onOpenChange(next))}>
      <AlertDialogContent
        // El foco vuelve a quien abrió el diálogo (useRestoreFocus en AlertDialogContent); onCloseAutoFocus permite elegir otro destino.
        onCloseAutoFocus={onCloseAutoFocus}
        // Con cuerpo, el diálogo no pasa del alto de la ventana: encabezado y pie fijos y solo el cuerpo se desplaza.
        className={cn("max-w-dialog-narrow rounded-card p-4 sm:rounded-card sm:p-6", hasBody && "max-h-dialog flex flex-col")}
      >
        <AlertDialogHeader className={hasBody ? "text-left" : undefined}>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {hasBody && (
          <div
            ref={setBodyEl}
            data-confirmation-body=""
            tabIndex={bodyScrolls ? 0 : undefined}
            role={bodyScrolls ? "region" : undefined}
            aria-label={bodyScrolls ? "Detalle" : undefined}
            className="min-h-0 max-h-scroll flex-1 overflow-y-auto rounded-btn pr-1 focus-visible:outline-none focus-visible:shadow-focus">
            {children}
          </div>
        )}
        <span role="status" className="sr-only">
          {busy ? busyLabel : ""}
        </span>
        <AlertDialogFooter>
          {/* Con una acción en curso se usa aria-disabled y no disabled: el botón con el foco sigue siendo el que lo tiene. */}
          <AlertDialogCancel
            className={cn(buttonVariants({ variant: "ghost" }), BUSY_CLASS)}
            aria-disabled={busy || undefined}
            onClick={(e) => {
              if (busy) e.preventDefault();
            }}
          >
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            className={cn(buttonVariants({ variant }), BUSY_CLASS)}
            aria-disabled={busy || undefined}
            onClick={(e) => {
              e.preventDefault();
              if (busy) return;
              onConfirm();
            }}
          >
            {busy ? busyLabel : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
