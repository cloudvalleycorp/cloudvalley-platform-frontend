import { useMemo, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { normalizeSearch } from "@/components/settings/TimezoneCombobox";
import { allCurrencies, currencyLabel } from "@/lib/currencies";
import { cn } from "@/lib/utils";

type Option = { code: string; label: string };

// Mismo patrón que TimezoneCombobox: botón de 44 px que abre un buscador con teclado (cmdk), la opción elegida
// queda a la vista al abrir, búsqueda sin tildes por nombre en español o por código.
export function CurrencyCombobox({
  id,
  value,
  onChange,
  disabled,
  suggested = null,
  pinned = [],
  pinnedHeading = "Moneda base y monedas ya usadas",
  label = "Moneda",
  placeholder = "Elegir una moneda",
  currencies,
  className,
}: {
  id?: string;
  value: string | null;
  onChange: (code: string) => void;
  disabled?: boolean;
  // Sugerencia inequívoca (región o huso). Solo se muestra primero: nunca se elige sola.
  suggested?: string | null;
  // Monedas que van antes del buscador completo (la base de la empresa y las ya usadas).
  pinned?: (string | null | undefined)[];
  pinnedHeading?: string;
  // Nombre accesible del selector ("Moneda base", "Moneda de CAC").
  label?: string;
  placeholder?: string;
  // Lista a ofrecer; por defecto todas las de Intl (src/lib/currencies.ts).
  currencies?: string[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  // Clave estable: un arreglo nuevo en cada render del padre no recalcula ~160 nombres.
  const pinnedKey = pinned.filter((c): c is string => !!c).join(",");
  const groups = useMemo(() => {
    const all = new Set(currencies ?? allCurrencies());
    if (value) all.add(value); // un valor guardado que el navegador no lista igual se ve
    const toOption = (code: string): Option => ({ code, label: currencyLabel(code) });
    const pinnedCodes = Array.from(new Set(pinnedKey ? pinnedKey.split(",").filter((c) => all.has(c)) : []));
    const suggestedCode = suggested && all.has(suggested) && !pinnedCodes.includes(suggested) ? suggested : null;
    const taken = new Set([...pinnedCodes, ...(suggestedCode ? [suggestedCode] : [])]);
    const rest = Array.from(all)
      .filter((c) => !taken.has(c))
      .map(toOption)
      .sort((a, b) => a.label.localeCompare(b.label, "es"));
    return { pinned: pinnedCodes.map(toOption), suggested: suggestedCode ? toOption(suggestedCode) : null, rest };
  }, [currencies, value, pinnedKey, suggested]);

  const scrollToCurrent = (el: HTMLElement | null) => {
    el?.scrollIntoView?.({ block: "center" });
  };

  const pick = (code: string) => {
    onChange(code);
    setOpen(false);
  };

  const item = (o: Option) => (
    <CommandItem
      key={o.code}
      value={`${o.label} ${o.code}`}
      onSelect={() => pick(o.code)}
      className="min-h-control-touch"
      ref={value === o.code ? scrollToCurrent : undefined}
    >
      <Check className={cn("mr-2 h-4 w-4", value === o.code ? "opacity-100" : "opacity-0")} aria-hidden />
      {o.label}
    </CommandItem>
  );

  const current = value ? currencyLabel(value) : null;
  const hasHeadings = groups.pinned.length > 0 || !!groups.suggested;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={current ? `${label}: ${current}` : `${label}: sin elegir`}
          disabled={disabled}
          className={cn("min-h-control-touch w-full justify-between font-normal", className)}
        >
          <span className={cn("truncate", !current && "text-text-secondary")}>{current ?? placeholder}</span>
          <ChevronsUpDown className="opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-popover-trigger min-w-surface-xs p-0"
        align="start"
        // Escape cierra solo el buscador: no llega a un formulario que también escucha Escape (InputsPanel).
        onKeyDown={(e) => {
          if (e.key === "Escape") e.stopPropagation();
        }}
      >
        <Command filter={(itemValue, search) => (normalizeSearch(itemValue).includes(normalizeSearch(search)) ? 1 : 0)}>
          <CommandInput placeholder="Buscar por nombre o código" aria-label="Buscar moneda" />
          <CommandList>
            <CommandEmpty>No hay monedas que coincidan con la búsqueda.</CommandEmpty>
            {groups.pinned.length > 0 && <CommandGroup heading={pinnedHeading}>{groups.pinned.map(item)}</CommandGroup>}
            {groups.suggested && <CommandGroup heading="Sugerida por la región">{item(groups.suggested)}</CommandGroup>}
            <CommandGroup heading={hasHeadings ? "Todas las monedas" : undefined}>{groups.rest.map(item)}</CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
