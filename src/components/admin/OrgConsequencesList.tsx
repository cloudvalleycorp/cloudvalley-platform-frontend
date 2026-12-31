import { orgDeactivationConsequences, type OrgKind } from "@/lib/orgDeactivation";

/** Lista de consecuencias de desactivar o eliminar una startup o un fondo (misma fuente para ambos diálogos). */
export function OrgConsequencesList({ kind, extra }: { kind: OrgKind; extra?: string }) {
  return (
    <ul className="list-disc space-y-2 pl-5 text-base">
      {orgDeactivationConsequences(kind).map((line) => (
        <li key={line}>{line}</li>
      ))}
      {extra && <li>{extra}</li>}
    </ul>
  );
}
