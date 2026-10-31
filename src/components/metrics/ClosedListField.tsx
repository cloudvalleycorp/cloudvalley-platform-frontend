import { useState } from "react";
import { FormField } from "@/components/FormField";
import { Input } from "@/components/ui/input";

const CREATE = "__crear__";

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

type Props = {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  // Texto del campo cuando se elige "Crear nueva".
  newPlaceholder: string;
  helpText?: string;
};

// Lista cerrada con las opciones que ya existen y una salida "Crear nueva", en lugar de un texto libre
// donde un error de tipeo crea otra categoría o unidad sin querer.
export function ClosedListField({ label, value, options, onChange, newPlaceholder, helpText }: Props) {
  const known = options.some((o) => o.value === value);
  // Un valor que no está en la lista (una métrica con una unidad propia) se edita como "nueva".
  const [creating, setCreating] = useState(value !== "" && !known);
  const showNew = creating || (value !== "" && !known);
  const id = `lista-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  return (
    <FormField label={label} htmlFor={id} helpText={helpText}>
      <select
        id={id}
        value={showNew ? CREATE : value}
        onChange={(e) => {
          if (e.target.value === CREATE) {
            setCreating(true);
            onChange("");
          } else {
            setCreating(false);
            onChange(e.target.value);
          }
        }}
        className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10"
      >
        <option value="">Elegí una</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        <option value={CREATE}>Crear nueva…</option>
      </select>
      {showNew && (
        <Input
          autoFocus={creating && value === ""}
          value={value}
          onChange={(e) => {
            // Si lo escrito es una opción que ya existe (sin importar mayúsculas ni tildes), se elige esa y no se crea un duplicado.
            const same = options.find((o) => norm(o.value) === norm(e.target.value) || norm(o.label) === norm(e.target.value));
            if (same) {
              setCreating(false);
              onChange(same.value);
            } else onChange(e.target.value);
          }}
          placeholder={newPlaceholder}
          aria-label={`${label}: nueva`}
        />
      )}
    </FormField>
  );
}
