import { TextWithContactLink } from "@/components/plan/AiUsageLine";
import { UsageMeter } from "@/components/plan/UsageMeter";
import { formatBytes } from "@/lib/bytes";
import type { GetPlanResponse } from "@/lib/plans";
import { storageModel } from "@/lib/storageLimits";

/** Espacio para documentos de la startup. No muestra nada si el servidor no entrega el tope. */
export function StorageMeter({ plan, compact = false, onlyWhenNear = false, hideNote = false, className }: { plan: GetPlanResponse | undefined; compact?: boolean; onlyWhenNear?: boolean; /** La pantalla ya ofrece su único contacto. */ hideNote?: boolean; className?: string }) {
  const model = storageModel(plan);
  if (!model) return null;
  if (onlyWhenNear && model.level !== "near" && model.level !== "exhausted") return null;
  return (
    <UsageMeter
      label="Espacio para tus documentos"
      used={model.used}
      limit={model.limit}
      formatValue={formatBytes}
      summary={model.summary}
      note={model.note && !hideNote ? <TextWithContactLink text={model.note} subject="Más espacio para mis documentos" /> : undefined}
      compact={compact}
      className={className}
      data-testid="storage-meter"
    />
  );
}
