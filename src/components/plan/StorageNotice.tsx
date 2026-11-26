import { usePlanUsage } from "@/hooks/usePlanUsage";
import { StorageMeter } from "@/components/plan/StorageMeter";

/** Aviso en el Data Room: aparece desde el 80% del espacio del plan y al llegar al tope. Sin datos del servidor no muestra nada. */
export function StorageNotice({ className }: { className?: string }) {
  const { data } = usePlanUsage();
  return <StorageMeter plan={data} compact onlyWhenNear className={className} />;
}
