import { useRef, useState } from "react";
import { toast } from "sonner";
import { Tags } from "lucide-react";
import { Badge, Button, SelectField } from "@/components/ds";
import { CHANGED_BY_STARTUP_LABEL, activeCohorts, setConnectionCohort, type FundCohort } from "@/lib/fundCohorts";
import type { Connection } from "@/lib/connections";

// Batch de una conexión activa. La línea se muestra siempre, con o sin batch asignado.
// - Lado fondo: el dueño lo asigna en la tarjeta; el miembro lo lee. Si el servidor informa que la última edición la hizo la startup, se avisa.
// - Lado startup: solo lectura (dueño y miembro). La autorización real es del servidor.
// El nombre es texto de un tercero: se muestra siempre como texto de React, nunca como HTML. La etiqueta no sale de este par fondo-startup.

const UNASSIGNED = "Sin asignar";

export function ConnectionCohort({
  connection,
  isFundSide,
  isOwner,
  fundCohorts,
  onChanged,
  onManage,
}: {
  connection: Connection;
  isFundSide: boolean;
  isOwner: boolean;
  /** Lista del propio fondo (solo lado fondo). */
  fundCohorts: FundCohort[] | undefined;
  onChanged: () => void;
  /** Abre la lista de batches del fondo (crear y gestionar). */
  onManage: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);

  const current = isFundSide ? connection.fund_cohort ?? null : connection.my_cohort ?? null;
  const options = activeCohorts(fundCohorts).map((c) => ({ id: c.id, name: c.name }));
  // El batch archivado que ya tiene la conexión sigue visible, aunque ya no se pueda elegir para otra.
  const withCurrent = current && !options.some((o) => o.id === current.id) ? [...options, { id: current.id, name: current.name }] : options;

  const change = async (cohortId: string) => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    try {
      const value = cohortId || null;
      const res = await setConnectionCohort(connection.counterpart_id, value);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(value ? "Batch actualizado." : "Batch quitado.");
      onChanged();
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  const changedByStartup = isFundSide && !!connection.fund_cohort?.changed_by;
  const editable = isFundSide && isOwner;

  return (
    <div className="text-xs text-text-secondary mt-2 flex flex-wrap items-end gap-3" data-testid={`cohort-${connection.counterpart_id}`}>
      {editable ? (
        <>
          <SelectField
            label="Batch"
            id={`cohort-${connection.connection_id}`}
            value={current?.id ?? ""}
            disabled={busy}
            onChange={(e) => void change(e.target.value)}
            aria-label={`Batch de ${connection.counterpart_name}`}
          >
            <option value="">{UNASSIGNED}</option>
            {withCurrent.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </SelectField>
          {fundCohorts && options.length === 0 && (
            <Button size="sm" variant="ghost" icon={<Tags aria-hidden="true" />} onClick={onManage}>
              Gestionar batches
            </Button>
          )}
        </>
      ) : (
        <span className="flex items-start gap-1">
          <Tags size={12} strokeWidth={1.5} className="shrink-0 mt-1" aria-hidden="true" />
          <span>
            Batch: <span className="text-text">{current?.name ?? UNASSIGNED}</span>
          </span>
        </span>
      )}
      {changedByStartup && <Badge>{CHANGED_BY_STARTUP_LABEL}</Badge>}
    </div>
  );
}
