import { useId, type HTMLAttributes, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "./Badge";
import { CheckboxBox } from "./Checkbox";
import styles from "./TaskRow.module.css";

export interface TaskRowProps extends Omit<HTMLAttributes<HTMLLIElement>, "onChange"> {
  label: string;
  /** Área de la tarea, en una pill a la derecha del texto desde sm y debajo de él en pantallas estrechas. */
  area?: string;
  /**
   * Tono de la pill de área. "neutral" por defecto (sin cambio de aspecto).
   * "warning" solo para la tarea vencida: Badge warning con su ícono y el texto de `area`, como en Roadmap.
   */
  areaTone?: "neutral" | "warning";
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

export function TaskRow({ label, area, areaTone = "neutral", done, onDoneChange, disabled = false, error, onOpen, className, "data-force": force, ...props }: TaskRowProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const text =
    onOpen && !disabled ? (
      <button type="button" id={`${id}-texto`} className={cn(styles.text, styles.open, "hit-target")} onClick={onOpen} data-force={force === "focus" ? "focus" : undefined}>
        {label}
      </button>
    ) : (
      <span id={`${id}-texto`} className={styles.text}>
        {label}
      </span>
    );
  return (
    <li className={cn(styles.item, className)} {...props}>
      {/* Con área, en estrecho el título puede ocupar varias líneas: la casilla va con la primera, no con el centro del bloque. */}
      <div
        className={cn(styles.row, done && styles.done, disabled && styles.disabled, onOpen && !disabled && styles.clickable, area && "max-sm:!items-start")}
        data-force={force === "hover" ? "hover" : undefined}
      >
        <CheckboxBox
          className={area ? styles.firstLine : undefined}
          checked={done}
          disabled={disabled}
          onCheckedChange={(value) => onDoneChange?.(value === true)}
          aria-labelledby={`${id}-texto`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        {area ? (
          // Con pill: en estrecho la pill va debajo del texto y el texto usa todo el ancho; desde sm, a la derecha como siempre.
          <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
            {text}
            <Badge variant={areaTone} className="self-start max-sm:!whitespace-normal sm:self-auto">
              {area}
            </Badge>
          </div>
        ) : (
          text
        )}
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
