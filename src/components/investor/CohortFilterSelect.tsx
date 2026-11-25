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
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)}
      aria-label="Filtrar por cohorte del fondo"
      className={className ?? "h-11 w-full sm:w-56 rounded-md border border-border bg-background px-3 text-sm"}
    >
      <option value="">Todas las cohortes</option>
      <option value={COHORT_NONE}>Sin cohorte</option>
      {cohorts.map((c) => (
        <option key={c.id} value={c.id}>
          {c.archived ? `${c.name} (archivada)` : c.name}
        </option>
      ))}
    </select>
  );
}
