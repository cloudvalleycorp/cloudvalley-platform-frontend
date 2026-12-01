import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Marco único de las pantallas sin menú (ingreso, código, aceptación, registro, invitación, onboarding).
// Anclado arriba y no centrado en vertical, para que la marca no salte de una pantalla a otra.
export function AuthShell({ children, wide = false, className }: { children: ReactNode; wide?: boolean; className?: string }) {
  return (
    <main className="min-h-screen bg-bg text-text flex flex-col items-center px-6 pt-page-offset pb-8">
      <div className={cn("w-full animate-fade-in", wide ? "max-w-surface-md" : "max-w-surface-sm", className)}>{children}</div>
    </main>
  );
}

// Título de página: Instrument Serif cursiva. Un título de más de una línea (`long`) va en Inter.
const TITLE_SHORT = "font-display italic font-normal text-display-sm leading-tight tracking-heading";
const TITLE_LONG = "text-lg font-semibold tracking-heading";

// Título y subtítulo de una pantalla del marco. El título es el h1.
export function AuthTitle({ title, subtitle, id, long = false }: { title: ReactNode; subtitle?: ReactNode; id?: string; long?: boolean }) {
  return (
    <div className="text-center mb-6">
      {/* Sin clase de color en el h1: cn() la confunde con el tamaño text-display-sm y lo borra. El color lo hereda de AuthShell. */}
      <h1 id={id} className={cn(long ? TITLE_LONG : TITLE_SHORT, "break-words")}>{title}</h1>
      {subtitle && <p className="text-base text-text-secondary mt-2 break-words">{subtitle}</p>}
    </div>
  );
}

// Enlace terciario bajo el botón. Las pantallas migradas usan ActionLink (components/ds).
export const AUTH_LINK_CLASS = "hit-target text-xs text-text underline underline-offset-2 hover:no-underline";

export function AuthLinks({ children }: { children: ReactNode }) {
  return <div className="auth-links mt-4 flex flex-col items-center gap-2">{children}</div>;
}
