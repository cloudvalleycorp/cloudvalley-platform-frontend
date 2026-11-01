import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Piezas compartidas de la pantalla Fuentes: píldora de estado y tarjeta base. Colores solo con tokens (texto en `-dark`).

export type Tone = "ok" | "warn" | "bad" | "neutral" | "teal";

const TONE: Record<Tone, string> = {
  ok: "bg-success/10 text-success-dark",
  warn: "bg-warning/20 text-warning-dark",
  bad: "bg-destructive/10 text-destructive-dark",
  neutral: "bg-secondary text-muted-foreground",
  teal: "bg-teal-subtle text-teal-dark",
};

export function StatusPill({ tone, children, dot = true }: { tone: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", TONE[tone])}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}

// Cómo se mantiene la fuente ("Se actualiza sola", "Subida una vez"), dicho con palabras y sin pastilla (D49).
export function KindLine({ children }: { children: ReactNode }) {
  return <span className="text-xs text-muted-foreground">{children}</span>;
}

export function SourceCard({
  title,
  badges,
  pill,
  attention,
  highlighted,
  id,
  children,
  actions,
}: {
  title: string;
  badges?: ReactNode;
  pill?: ReactNode;
  attention?: "warn" | "bad";
  highlighted?: boolean;
  id?: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <article
      id={id}
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-card p-5 transition-colors",
        attention === "warn" ? "border-warning" : attention === "bad" ? "border-destructive/40" : "border-border",
        highlighted && "ring-2 ring-ring"
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="min-w-0 break-words text-base font-medium">{title}</h3>
            {badges}
          </div>
        </div>
        {pill}
      </div>
      {children}
      {actions && <div className="flex flex-wrap gap-2 border-t border-border/60 pt-3.5">{actions}</div>}
    </article>
  );
}
