import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "control-h flex w-full rounded-btn border border-border-control bg-bg aria-[invalid=true]:border-danger px-3 py-2 text-md file:border-0 file:bg-transparent file:text-base file:font-medium file:text-text placeholder:text-text-secondary focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50 md:text-base",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
