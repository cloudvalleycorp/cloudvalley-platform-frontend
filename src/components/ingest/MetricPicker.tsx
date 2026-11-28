import { useMemo, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { MetricDef } from "@/lib/metrics";
import { groupMetrics, type MetricSuggestion } from "@/lib/metricSuggestions";

const SELECT_CLASS =
  "min-h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const NEW_METRIC = "__new_metric__";

// Con pocas métricas alcanza una lista simple; con muchas hace falta buscar.
export const SEARCH_FROM = 12;

type Props = {
  id: string;
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  // Todas las métricas de la empresa. Las que se calculan solas se ven, pero no se pueden elegir.
  metrics: MetricDef[];
  suggestions?: MetricSuggestion[];
  emptyLabel: string;
  disabled?: boolean;
  onCreateNew?: (done: (metricId: string) => void) => void;
};

export function MetricPicker({ id, label, value, onChange, metrics, suggestions = [], emptyLabel, disabled, onCreateNew }: Props) {
  const groups = useMemo(() => groupMetrics(metrics, suggestions.map((s) => s.metricId)), [metrics, suggestions]);
  const total = groups.suggested.length + groups.assignable.length + groups.calculated.length;
  const create = () => onCreateNew?.((metricId) => onChange(metricId));

  if (total <= SEARCH_FROM) {
    return (
      <select
        id={id}
        aria-label={label}
        disabled={disabled}
        className={SELECT_CLASS}
        value={value ?? ""}
        onChange={(e) => {
          if (e.target.value === NEW_METRIC) return create();
          onChange(e.target.value || null);
        }}
      >
        <option value="">{emptyLabel}</option>
        {groups.suggested.length > 0 && (
          <optgroup label="Sugeridas">
            {groups.suggested.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </optgroup>
        )}
        {groups.assignable.map((m) => (
          <option key={m.id} value={m.id}>{m.name}</option>
        ))}
        {groups.calculated.length > 0 && (
          <optgroup label="Se calculan solas, no reciben valores">
            {groups.calculated.map((m) => (
              <option key={m.id} value={m.id} disabled>{m.name}</option>
            ))}
          </optgroup>
        )}
        {onCreateNew && <option value={NEW_METRIC}>Crear métrica nueva…</option>}
      </select>
    );
  }

  return <SearchablePicker {...{ id, label, value, onChange, metrics, emptyLabel, disabled, groups, create, hasCreate: !!onCreateNew }} />;
}

function SearchablePicker({
  id,
  label,
  value,
  onChange,
  metrics,
  emptyLabel,
  disabled,
  groups,
  create,
  hasCreate,
}: {
  id: string;
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  metrics: MetricDef[];
  emptyLabel: string;
  disabled?: boolean;
  groups: ReturnType<typeof groupMetrics>;
  create: () => void;
  hasCreate: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? metrics.find((m) => m.id === value) : undefined;
  const pick = (v: string | null) => {
    onChange(v);
    setOpen(false);
  };
  const item = (m: MetricDef, calc = false) => (
    <CommandItem
      key={m.id}
      value={`${m.name} ${m.category} ${m.id}`}
      disabled={calc}
      onSelect={() => pick(m.id)}
      className="min-h-11 items-start gap-2"
    >
      <Check size={16} className={cn("mt-0.5 shrink-0", value === m.id ? "opacity-100" : "opacity-0")} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block break-words">{m.name}</span>
        <span className="block text-xs text-muted-foreground">
          {calc ? "Se calcula sola, no recibe valores" : m.category}
          {m.unit ? ` · ${m.unit}` : ""}
        </span>
      </span>
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-label={selected ? `${label}: ${selected.name}` : label}
          disabled={disabled}
          className={cn(SELECT_CLASS, "flex items-center justify-between gap-2 text-left", !selected && "text-muted-foreground")}
        >
          <span className="min-w-0 flex-1 truncate">{selected ? selected.name : emptyLabel}</span>
          <ChevronsUpDown size={16} className="shrink-0 opacity-50" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(24rem,calc(100vw-2rem))] p-0" align="start">
        <Command>
          <CommandInput placeholder={`Buscar entre ${groups.suggested.length + groups.assignable.length + groups.calculated.length} métricas`} aria-label="Buscar métrica" />
          <CommandList className="max-h-72">
            <CommandEmpty>Ninguna métrica se llama así. Prueba con otra palabra o crea una nueva.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="__none__ no cargar" onSelect={() => pick(null)} className="min-h-11">
                <Check size={16} className={cn("mr-2 shrink-0", value ? "opacity-0" : "opacity-100")} aria-hidden="true" />
                {emptyLabel}
              </CommandItem>
            </CommandGroup>
            {groups.suggested.length > 0 && <CommandGroup heading="Sugeridas">{groups.suggested.map((m) => item(m))}</CommandGroup>}
            {groups.assignable.length > 0 && <CommandGroup heading="Reciben valores">{groups.assignable.map((m) => item(m))}</CommandGroup>}
            {groups.calculated.length > 0 && <CommandGroup heading="Se calculan solas">{groups.calculated.map((m) => item(m, true))}</CommandGroup>}
            {hasCreate && (
              <CommandGroup>
                <CommandItem
                  value="__crear__ crear métrica nueva"
                  onSelect={() => {
                    setOpen(false);
                    create();
                  }}
                  className="min-h-11"
                >
                  Crear métrica nueva…
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
