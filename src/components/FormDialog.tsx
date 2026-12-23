import { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import styles from "./FormDialog.module.css";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type FormDialogSize = "narrow" | "regular" | "xwide";

// Clases completas y literales para que Tailwind las vea. El tope de pantalla ya va dentro de max-w-dialog-* (tailwind.tokens.config.cjs);
// por debajo de sm manda max-w-viewport.
const SIZE_CLASS: Record<FormDialogSize, string> = {
  narrow: "sm:max-w-dialog-narrow",
  regular: "sm:max-w-dialog-regular",
  xwide: "sm:max-w-dialog-xwide",
};

export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  onSubmit,
  submitLabel = "Guardar",
  submitVariant = "default",
  cancelLabel = "Cancelar",
  busy = false,
  submitDisabled = false,
  contentClassName,
  footerClassName,
  preventDismiss = false,
  onOpenAutoFocus,
  onCloseAutoFocus,
  size,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Overrides the default Cancelar/Guardar footer for dialogs with custom actions. */
  footer?: ReactNode;
  onSubmit?: () => void;
  submitLabel?: string;
  submitVariant?: "default" | "destructive";
  cancelLabel?: string;
  busy?: boolean;
  /** Deshabilita solo el botón principal (formulario incompleto o falta elegir). Cancelar, la X y Escape siguen funcionando; `busy` es solo para "guardando". */
  submitDisabled?: boolean;
  contentClassName?: string;
  footerClassName?: string;
  /** Escape y clic fuera no cierran el diálogo (contenido que no se vuelve a mostrar). Los botones de cerrar siguen funcionando. */
  preventDismiss?: boolean;
  /** Foco inicial propio. Sin esto Radix enfoca el primer control del DOM, que es el pie (Cancelar) si el contenido aún no tiene controles. */
  onOpenAutoFocus?: (event: Event) => void;
  /** Destino propio al cerrar. `preventDefault()` evita que el foco vuelva a quien abrió el diálogo (p. ej. cuando otro diálogo ya tomó el foco). */
  onCloseAutoFocus?: (event: Event) => void;
  /**
   * ADR-0079, primer corte. Sin `size` el diálogo es el de siempre (448, cuerpo de 60vh con su scroll). Con `size`: ancho por token,
   * una sola zona de scroll (el cuerpo), encabezado y pie fijos, clic fuera no cierra, y `busy` bloquea Escape, la X y Cancelar.
   */
  size?: FormDialogSize;
  /** Error al guardar, arriba de los botones con role="alert". Solo se muestra con `size` (sin `size`, cada diálogo lo pone en su cuerpo). */
  error?: ReactNode;
}) {
  if (size) {
    return (
      <Dialog open={open} onOpenChange={(o) => (o || !busy) && onOpenChange(o)}>
        <DialogContent
          hideClose={busy}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn(
            "flex max-h-dialog max-w-viewport flex-col gap-0 overflow-hidden rounded-card p-0 sm:rounded-card",
            SIZE_CLASS[size],
            contentClassName,
          )}
          onEscapeKeyDown={preventDismiss || busy ? (e) => e.preventDefault() : undefined}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <DialogHeader className="shrink-0 border-b p-4 pr-12 text-left sm:p-6 sm:pr-12">
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">{children}</div>
          <div className="flex shrink-0 flex-col gap-3 border-t p-4 sm:p-6">
            {error && (
              <div role="alert" className="flex items-start gap-2 text-base text-danger">
                <AlertCircle className={styles.errorIcon} aria-hidden />
                <span>{error}</span>
              </div>
            )}
            <DialogFooter className={cn("gap-3 sm:space-x-0", footerClassName)}>
              {footer ?? (
                <>
                  <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
                    {cancelLabel}
                  </Button>
                  <Button variant={submitVariant} onClick={onSubmit} disabled={busy || submitDisabled}>
                    {submitLabel}
                  </Button>
                </>
              )}
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn("sm:max-w-surface-md", contentClassName)}
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={preventDismiss ? (e) => e.preventDefault() : undefined}
        onInteractOutside={preventDismiss ? (e) => e.preventDefault() : undefined}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-3 py-2 max-h-scroll overflow-y-auto pr-1">{children}</div>
        <DialogFooter className={footerClassName}>
          {footer ?? (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                {cancelLabel}
              </Button>
              <Button variant={submitVariant} onClick={onSubmit} disabled={busy || submitDisabled}>
                {submitLabel}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
