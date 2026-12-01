import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2 py-1 text-xs font-semibold transition-colors focus:outline-none focus:shadow-focus ",
  {
    variants: {
      variant: {
        default: "border-transparent bg-btn-primary-bg text-btn-primary-text hover:bg-btn-primary-hover",
        secondary: "border-transparent bg-pill-bg text-pill-text hover:bg-btn-ghost-hover-bg",
        destructive: "border-transparent bg-danger text-on-danger hover:bg-danger-hover",
        success: "border-transparent bg-success-subtle text-success",
        warning: "border-transparent bg-warning-subtle text-warning",
        // Sin uso en la app. El turquesa salió del sistema (skill cloudvalley-brand): queda como badge de contexto.
        teal: "border-transparent bg-accent-subtle text-accent-text",
        outline: "text-text",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
