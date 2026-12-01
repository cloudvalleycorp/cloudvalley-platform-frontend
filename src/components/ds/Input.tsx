import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { AlertCircle, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./Input.module.css";

interface FieldProps {
  /** Label visible, obligatorio. El placeholder no lo reemplaza. */
  label: ReactNode;
  hint?: ReactNode;
  /** Error: borde --danger, mensaje con ícono, aria-invalid y aria-describedby. */
  error?: ReactNode;
  className?: string;
}

function useField(id: string | undefined, hint: ReactNode, error: ReactNode) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const messageId = `${controlId}-mensaje`;
  return {
    controlId,
    messageId,
    aria: {
      id: controlId,
      "aria-invalid": error ? (true as const) : undefined,
      "aria-describedby": error || hint ? messageId : undefined,
    },
  };
}

function Field({ label, hint, error, className, controlId, messageId, children }: FieldProps & { controlId: string; messageId: string; children: ReactNode }) {
  return (
    <div className={cn(styles.field, className)}>
      <label htmlFor={controlId} className={styles.label}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={messageId} className={cn(styles.message, styles.error)}>
          <AlertCircle aria-hidden="true" />
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className={styles.message}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export type TextFieldProps = FieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, "className">;

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField({ label, hint, error, className, id, type = "text", ...props }, ref) {
  const { controlId, messageId, aria } = useField(id, hint, error);
  return (
    <Field label={label} hint={hint} error={error} className={className} controlId={controlId} messageId={messageId}>
      <input ref={ref} type={type} className={cn(styles.control, "control-h")} {...aria} {...props} />
    </Field>
  );
});

export type SearchFieldProps = Omit<TextFieldProps, "type">;

export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField({ label, hint, error, className, id, ...props }, ref) {
  const { controlId, messageId, aria } = useField(id, hint, error);
  return (
    <Field label={label} hint={hint} error={error} className={className} controlId={controlId} messageId={messageId}>
      <div className={styles.wrap}>
        <Search className={cn(styles.icon, styles.iconStart)} aria-hidden="true" />
        <input ref={ref} type="search" className={cn(styles.control, styles.search, "control-h")} {...aria} {...props} />
      </div>
    </Field>
  );
});

export type TextAreaFieldProps = FieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className">;

export const TextAreaField = forwardRef<HTMLTextAreaElement, TextAreaFieldProps>(function TextAreaField(
  { label, hint, error, className, id, rows = 3, ...props },
  ref,
) {
  const { controlId, messageId, aria } = useField(id, hint, error);
  return (
    <Field label={label} hint={hint} error={error} className={className} controlId={controlId} messageId={messageId}>
      <textarea ref={ref} rows={rows} className={cn(styles.control, styles.textarea)} {...aria} {...props} />
    </Field>
  );
});

export type SelectFieldProps = FieldProps & Omit<SelectHTMLAttributes<HTMLSelectElement>, "className">;

/** Select nativo con ícono de despliegue. Las opciones van como hijos <option>. */
export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(function SelectField(
  { label, hint, error, className, id, children, ...props },
  ref,
) {
  const { controlId, messageId, aria } = useField(id, hint, error);
  return (
    <Field label={label} hint={hint} error={error} className={className} controlId={controlId} messageId={messageId}>
      <div className={styles.wrap}>
        <select ref={ref} className={cn(styles.control, styles.select, "control-h")} {...aria} {...props}>
          {children}
        </select>
        <ChevronDown className={cn(styles.icon, styles.iconEnd)} aria-hidden="true" />
      </div>
    </Field>
  );
});
