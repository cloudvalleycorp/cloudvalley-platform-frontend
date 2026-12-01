import type { ReactNode } from "react";
import { SelectField } from "@/components/ds";
import type { DataRoomTask } from "@/lib/dataRoom";

type Props = {
  tasks: DataRoomTask[];
  value: string | null;
  onChange: (taskId: string | null) => void;
  label: ReactNode;
  hint?: ReactNode;
  /** "· ya cargado" junto a las tareas ya completas — usado en "Agregar documento", no en la fila. */
  showDoneSuffix?: boolean;
  noneLabel?: string;
  className?: string;
};

export function TaskSelector({ tasks, value, onChange, label, hint, showDoneSuffix = false, noneLabel = "Sin vincular", className }: Props) {
  // Si la tarea vinculada no está en la lista (todavía cargando), el select nativo no debe mostrar "Sin vincular".
  const unlisted = value !== null && !tasks.some((t) => t.id === value);
  return (
    <SelectField label={label} hint={hint} className={className} value={value ?? "none"} onChange={(e) => onChange(e.target.value === "none" ? null : e.target.value)}>
      <option value="none">{noneLabel}</option>
      {unlisted && <option value={value}>Tarea vinculada</option>}
      {tasks.map((t) => (
        <option key={t.id} value={t.id}>
          {t.title}
          {showDoneSuffix && t.done ? " · ya cargado" : ""}
        </option>
      ))}
    </SelectField>
  );
}
