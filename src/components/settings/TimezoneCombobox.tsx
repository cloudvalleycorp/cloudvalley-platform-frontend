import { useMemo, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";

const AREAS: Record<string, string> = {
  America: "América",
  Europe: "Europa",
  Africa: "África",
  Pacific: "Pacífico",
  Atlantic: "Atlántico",
  Indian: "Índico",
  Antarctica: "Antártida",
};

// Desplazamiento respecto de UTC ("UTC-3"), o null si el huso no es válido o no se puede calcular:
// nunca se inventa "UTC" para un huso desconocido.
export function offsetLabel(zone: string): string | null {
  try {
    const part = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "shortOffset" })
      .formatToParts(new Date())
      .find((p) => p.type === "timeZoneName")?.value;
    if (!part) return null;
    // ICU 78 (Node 22 y navegadores recientes) escribe "GMT+0" para UTC; versiones anteriores, "GMT".
    if (/^GMT([+-]0(:00)?)?$/.test(part)) return "UTC";
    return part.replace("GMT", "UTC");
  } catch {
    return null;
  }
}

// Búsqueda sin tildes ni mayúsculas: "México" encuentra America/Mexico_City.
export function normalizeSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

// Nombre legible: "America/Argentina/Buenos_Aires" -> "América/Argentina/Buenos Aires (UTC-3)".
// Si el nombre ya es el desplazamiento ("UTC"), no se repite: "UTC", no "UTC (UTC)".
export function timezoneLabel(zone: string): string {
  const parts = zone.split("/").map((p) => p.replace(/_/g, " "));
  if (AREAS[parts[0]]) parts[0] = AREAS[parts[0]];
  const name = parts.join("/");
  const offset = offsetLabel(zone);
  return offset && offset !== name ? `${name} (${offset})` : name;
}

export function TimezoneCombobox({
  id,
  value,
  zones,
  suggested,
  onChange,
  disabled,
}: {
  id: string;
  value: string | null;
  zones: string[];
  suggested: string | null;
  onChange: (zone: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const options = useMemo(() => zones.map((z) => ({ zone: z, label: timezoneLabel(z) })), [zones]);
  const suggestedOption = options.find((o) => o.zone === suggested) ?? null;
  const rest = options.filter((o) => o.zone !== suggestedOption?.zone);

  // Al abrir, la opción elegida queda a la vista (la lista tiene ~400 husos).
  const scrollToCurrent = (el: HTMLElement | null) => {
    el?.scrollIntoView?.({ block: "center" });
  };

  const pick = (zone: string) => {
    onChange(zone);
    setOpen(false);
  };

  const item = (o: { zone: string; label: string }) => (
    <CommandItem
      key={o.zone}
      value={`${o.label} ${o.zone}`}
      onSelect={() => pick(o.zone)}
      className="min-h-control-touch"
      ref={value === o.zone ? scrollToCurrent : undefined}
    >
      <Check className={cn("mr-2 h-4 w-4", value === o.zone ? "opacity-100" : "opacity-0")} aria-hidden />
      {o.label}
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={value ? `Huso horario: ${timezoneLabel(value)}` : "Huso horario: sin elegir"}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className="truncate">{value ? timezoneLabel(value) : "Elige un huso horario"}</span>
          <ChevronsUpDown className="opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-popover-trigger p-0" align="start">
        <Command filter={(itemValue, search) => (normalizeSearch(itemValue).includes(normalizeSearch(search)) ? 1 : 0)}>
          <CommandInput placeholder="Buscar por ciudad o país" aria-label="Buscar huso horario" />
          <CommandList>
            <CommandEmpty>No encontramos ese huso. Prueba con el nombre de una ciudad.</CommandEmpty>
            {suggestedOption && <CommandGroup heading="Sugerido por tu navegador">{item(suggestedOption)}</CommandGroup>}
            <CommandGroup heading={suggestedOption ? "Todos los husos" : undefined}>{rest.map(item)}</CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
