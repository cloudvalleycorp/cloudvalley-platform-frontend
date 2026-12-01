import { Button } from "@/components/ds";

type Props = {
  /** Nombres de las métricas de carga que faltan. */
  names: string[];
  /** Lleva a cargar la primera que falta. Sin esto (quien mira no carga) solo se dice qué falta. */
  onLoad?: () => void;
};

// "Te falta cargar: CAC, Clientes nuevos" con un botón que lleva a la fila (D46).
// Lo usan las tarjetas calculadas del Explorador y los KPIs del Overview.
export function MissingInputsNotice({ names, onLoad }: Props) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-xs text-text-secondary">Te falta cargar: {names.join(", ")}</p>
      {onLoad && (
        <Button variant="secondary" size="sm" onClick={onLoad} className="h-auto max-w-full whitespace-normal py-2 text-left">
          {`Cargar ${names[0]}`}
        </Button>
      )}
    </div>
  );
}
