import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COHORT_NONE, type FundCohort } from "@/lib/fundCohorts";

// Filtro por "Cohorte del fondo". Oculto mientras el fondo no tenga cohortes (mismo criterio que SegmentFilterSelect).
// Los nombres son texto de un tercero (el propio fondo): se pintan como texto de React.
export function CohortFilterSelect({
  cohorts,
  value,
  onChange,
  className,
}: {
  cohorts: FundCohort[];
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  className?: string;
}) {
  if (cohorts.length === 0) return null;
  return (
    <Select value={value ?? "all"} onValueChange={(v) => onChange(v === "all" ? undefined : v)}>
      <SelectTrigger className={className ?? "w-full sm:w-auto sm:gap-2"} aria-label="Filtrar por batch del fondo">
        <SelectValue placeholder="Todos los batches" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Todos los batches</SelectItem>
        <SelectItem value={COHORT_NONE}>Sin batch</SelectItem>
        {cohorts.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.archived ? `${c.name} (archivado)` : c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
