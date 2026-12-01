import * as React from "react";
import * as TogglePrimitive from "@radix-ui/react-toggle";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const toggleVariants = cva(
  "inline-flex items-center justify-center rounded-btn text-base font-medium transition-colors hover:bg-surface-sidebar hover:text-text-secondary focus-visible:outline-none focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-btn-ghost-hover-bg data-[state=on]:text-text",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border border-border-control bg-transparent hover:bg-btn-ghost-hover-bg hover:text-text",
      },
      size: {
        default: "h-btn-lg px-3",
        sm: "h-btn-md px-2",
        lg: "h-control-touch px-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

const Toggle = React.forwardRef<
  React.ElementRef<typeof TogglePrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof TogglePrimitive.Root> & VariantProps<typeof toggleVariants>
>(({ className, variant, size, ...props }, ref) => (
  <TogglePrimitive.Root ref={ref} className={cn(toggleVariants({ variant, size, className }))} {...props} />
));

Toggle.displayName = TogglePrimitive.Root.displayName;

export { Toggle, toggleVariants };
