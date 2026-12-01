import { useId, type HTMLAttributes, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "./Badge";
import { CheckboxBox } from "./Checkbox";
import styles from "./TaskRow.module.css";

export interface TaskRowProps extends Omit<HTMLAttributes<HTMLLIElement>, "onChange"> {
  label: string;
  /** Área de la tarea, en una pill neutral a la derecha. */
  area?: string;
  done: boolean;
  onDoneChange?: (done: boolean) => void;
  /** Tarea de solo lectura. */
  disabled?: boolean;
  /** Si no se pudo guardar: la marca vuelve atrás (lo decide quien llama) y el mensaje aparece bajo la fila. */
  error?: ReactNode;
  /** Si el texto abre un detalle, tiene foco propio y la fila tiene hover. */
  onOpen?: () => void;
  /** Solo para el catálogo: fuerza hover en la fila o foco en el texto. */
  "data-force"?: "hover" | "focus";
}

export function TaskRow({ label, area, done, onDoneChange, disabled = false, error, onOpen, className, "data-force": force, ...props }: TaskRowProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <li className={cn(styles.item, className)} {...props}>
      <div className={cn(styles.row, done && styles.done, disabled && styles.disabled, onOpen && !disabled && styles.clickable)} data-force={force === "hover" ? "hover" : undefined}>
        <CheckboxBox
          checked={done}
          disabled={disabled}
          onCheckedChange={(value) => onDoneChange?.(value === true)}
          aria-labelledby={`${id}-texto`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        {onOpen && !disabled ? (
          <button type="button" id={`${id}-texto`} className={cn(styles.text, styles.open, "hit-target")} onClick={onOpen} data-force={force === "focus" ? "focus" : undefined}>
            {label}
          </button>
        ) : (
          <span id={`${id}-texto`} className={styles.text}>
            {label}
          </span>
        )}
        {area ? <Badge variant="neutral">{area}</Badge> : null}
      </div>
      {error ? (
        <p id={errorId} className={styles.error} role="alert">
          <AlertCircle aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </li>
  );
}

export function TaskList({ className, ...props }: HTMLAttributes<HTMLUListElement>) {
  return <ul className={cn(styles.list, className)} {...props} />;
}

/** Lista sin tareas. */
export function TaskListEmpty({ children }: { children: ReactNode }) {
  return <p className={styles.empty}>{children}</p>;
}
