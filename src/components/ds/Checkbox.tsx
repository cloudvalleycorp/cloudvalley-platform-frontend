import { forwardRef, useId, type ComponentPropsWithoutRef, type ElementRef, type ReactNode } from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { AlertCircle, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./Checkbox.module.css";

interface ChoiceFieldProps {
  /** Label visible, obligatorio. */
  label: ReactNode;
  hint?: ReactNode;
  /** Mensaje de error: borde en --danger, aria-invalid y aria-describedby. */
  error?: ReactNode;
}

function FieldText({ id, label, hint, error, messageId }: ChoiceFieldProps & { id: string; messageId: string }) {
  return (
    <span className={styles.text}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {error ? (
        <span id={messageId} className={cn(styles.message, styles.error)}>
          <AlertCircle aria-hidden="true" />
          {error}
        </span>
      ) : hint ? (
        <span id={messageId} className={styles.message}>
          {hint}
        </span>
      ) : null}
    </span>
  );
}

export type CheckboxProps = ChoiceFieldProps & Omit<ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>, "children">;

export const Checkbox = forwardRef<ElementRef<typeof CheckboxPrimitive.Root>, CheckboxProps>(function Checkbox(
  { label, hint, error, id, className, ...props },
  ref,
) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const messageId = `${controlId}-mensaje`;
  return (
    <div className={cn(styles.field, className)}>
      <CheckboxPrimitive.Root
        ref={ref}
        id={controlId}
        className={cn(styles.box, "hit-target")}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        {...props}
      >
        <CheckboxPrimitive.Indicator>
          <Check aria-hidden="true" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <FieldText id={controlId} label={label} hint={hint} error={error} messageId={messageId} />
    </div>
  );
});

export type SwitchProps = ChoiceFieldProps & Omit<ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>, "children">;

export const Switch = forwardRef<ElementRef<typeof SwitchPrimitive.Root>, SwitchProps>(function Switch(
  { label, hint, error, id, className, ...props },
  ref,
) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const messageId = `${controlId}-mensaje`;
  return (
    <div className={cn(styles.field, className)}>
      <SwitchPrimitive.Root
        ref={ref}
        id={controlId}
        className={cn(styles.switch, "hit-target")}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        {...props}
      >
        <SwitchPrimitive.Thumb className={styles.thumb} />
      </SwitchPrimitive.Root>
      <FieldText id={controlId} label={label} hint={hint} error={error} messageId={messageId} />
    </div>
  );
});

/** Solo la casilla, para filas que ya tienen su propio texto como label (TaskRow). */
export const CheckboxBox = forwardRef<ElementRef<typeof CheckboxPrimitive.Root>, ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>>(
  function CheckboxBox({ className, ...props }, ref) {
    return (
      <CheckboxPrimitive.Root ref={ref} className={cn(styles.box, "hit-target", className)} {...props}>
        <CheckboxPrimitive.Indicator>
          <Check aria-hidden="true" />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
    );
  },
);
