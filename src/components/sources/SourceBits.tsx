import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Badge, type BadgeVariant } from "@/components/ds";

// Piezas compartidas de la pantalla Fuentes: píldora de estado y tarjeta base. Colores solo con tokens (Badge base).

export type Tone = "ok" | "warn" | "bad" | "neutral" | "teal";

// Etiquetas con el Badge base: éxito, aviso y error llevan ícono; lo neutro usa el par de la pill (contraste AA).
const TONE: Record<Tone, BadgeVariant> = {
  ok: "success",
  warn: "warning",
  bad: "danger",
  neutral: "neutral",
  teal: "neutral",
};

export function StatusPill({ tone, children }: { tone: Tone; children: ReactNode; dot?: boolean }) {
  return <Badge variant={TONE[tone]}>{children}</Badge>;
}

// Cómo se mantiene la fuente ("Se actualiza sola", "Subida una vez"), dicho con palabras y sin pastilla (D49).
export function KindLine({ children }: { children: ReactNode }) {
  return <span className="text-xs text-text-secondary">{children}</span>;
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
        "flex flex-col gap-3 rounded-card border bg-surface-card p-5 transition-colors",
        attention === "warn" ? "border-warning-border" : attention === "bad" ? "border-danger-border" : "border-border",
        highlighted && "shadow-focus"
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="min-w-0 break-words text-md font-medium">{title}</h3>
            {badges}
          </div>
        </div>
        {pill}
      </div>
      {children}
      {actions && <div className="flex flex-wrap gap-2 border-t border-border pt-4">{actions}</div>}
    </article>
  );
}
