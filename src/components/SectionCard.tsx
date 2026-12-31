import { ReactNode } from "react";
import { cn } from "@/lib/utils";

const PADDING = {
  sm: "p-4",
  md: "p-6",
  lg: "p-8",
} as const;

export function SectionCard({
  title,
  description,
  action,
  children,
  padding = "md",
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  padding?: keyof typeof PADDING;
  className?: string;
}) {
  return (
    <section className={cn("border border-border rounded-card bg-surface-card", PADDING[padding], className)}>
      {(title || action) && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
          <div className="min-w-0">
            {title && <h2 className="text-base font-medium text-text">{title}</h2>}
            {description && <p className="text-xs text-text-secondary mt-1">{description}</p>}
          </div>
          {action && <div className="flex items-center gap-2 sm:shrink-0">{action}</div>}
        </div>
      )}
      {!title && description && <p className="text-xs text-text-secondary mb-4">{description}</p>}
      {children}
    </section>
  );
}
