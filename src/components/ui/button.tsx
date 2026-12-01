import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "hit-target inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-btn text-base font-medium transition-colors focus-visible:outline-none focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-btn-primary-bg text-btn-primary-text hover:bg-btn-primary-hover",
        destructive: "bg-danger text-on-danger hover:bg-danger-hover",
        outline: "border border-border-control bg-bg hover:bg-btn-ghost-hover-bg hover:text-text",
        secondary: "bg-pill-bg text-pill-text hover:bg-btn-ghost-hover-bg",
        ghost: "hover:bg-btn-ghost-hover-bg hover:text-text",
        // Link de acción: azul de acción con flecha (mockup, DS1). El naranja
        // queda para el CTA, así un link no compite con el botón principal.
        link: "text-text underline-offset-4 hover:underline",
      },
      size: {
        // Alto visual del sistema nuevo (32/36/40); el área táctil de 44 px la da la clase hit-target con puntero grueso.
        default: "h-btn-md px-4 py-2",
        sm: "h-8 px-3",
        lg: "h-btn-lg px-5",
        icon: "h-btn-md w-btn-md",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
