import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type { Segment } from "@/lib/portfolioIntelligence";

// Se usa junto a useSegmentFilter.ts en las 5 pantallas portfolio-wide de
// investor. Oculto por completo sin segmentos creados todavía — progressive
// disclosure, mismo criterio que el empty state de "Crear el primero" en
// FundMetricRequirements.tsx.
export function SegmentFilterSelect({
  segments,
  value,
  onChange,
  failed = false,
  onRetry,
}: {
  segments: Segment[];
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  /** La lectura de segmentos falló: no es "sin segmentos", el filtro no desaparece sin avisar. */
  failed?: boolean;
  onRetry?: () => void;
}) {
  if (failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
        No pudimos cargar los segmentos.
        {onRetry && (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Reintentar
          </Button>
        )}
      </div>
    );
  }
  if (segments.length === 0) return null;
  return (
    <Select value={value ?? "all"} onValueChange={(v) => onChange(v === "all" ? undefined : v)}>
      <SelectTrigger className="w-full sm:w-auto sm:gap-2" aria-label="Filtrar por segmento">
        <SelectValue placeholder="Todos los segmentos" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Todos los segmentos</SelectItem>
        {segments.map((s) => (
          <SelectItem key={s.segment_id} value={s.segment_id}>
            {s.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
