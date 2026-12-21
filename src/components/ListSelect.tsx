import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Lista cerrada. Si la cuenta ya tenía un valor escrito a mano que no está en la lista, se conserva como opción hasta que elija otro. */
export function ListSelect({ id, value, onChange, options, placeholder }: { id: string; value: string; onChange: (v: string) => void; options: readonly { value: string; label: string }[]; placeholder: string }) {
  // Un valor que solo difiere en mayúsculas o espacios de una opción se toma como esa opción (sin duplicarla); el valor guardado no se toca hasta que se elija otra.
  const key = value.trim().toLowerCase();
  const match = value ? options.find((o) => o.value.toLowerCase() === key) : undefined;
  const extra = value && !match ? [{ value, label: value }] : [];
  const shown = match ? match.value : value;
  return (
    <Select value={shown || undefined} onValueChange={onChange}>
      <SelectTrigger id={id} className="h-control-touch">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {[...extra, ...options].map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
