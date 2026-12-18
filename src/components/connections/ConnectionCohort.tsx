import { useRef, useState } from "react";
import { toast } from "sonner";
import { Tags } from "lucide-react";
import { Badge, Button, SelectField } from "@/components/ds";
import { CHANGED_BY_STARTUP_LABEL, activeCohorts, setConnectionCohort, type FundCohort } from "@/lib/fundCohorts";
import type { Connection } from "@/lib/connections";
import styles from "./ConnectionCohort.module.css";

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
  inTable = false,
}: {
  connection: Connection;
  isFundSide: boolean;
  isOwner: boolean;
  /** Lista del propio fondo (solo lado fondo). */
  fundCohorts: FundCohort[] | undefined;
  onChanged: () => void;
  /** Abre la lista de batches del fondo (crear y gestionar). */
  onManage: () => void;
  /** En la tabla del fondo la columna ya dice "Batch" y la cabecera trae "Administrar batches": el rótulo queda solo para el lector de pantalla y no se repite el botón por fila. */
  inTable?: boolean;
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
  // Sin batches creados un select de una sola opción no sirve: se lee "Sin asignar" y la lista se abre desde "Administrar batches" (o, fuera de la tabla, desde el botón).
  const noCohortsYet = !!fundCohorts && options.length === 0 && !current;
  const editable = isFundSide && isOwner && !noCohortsYet;
  const canManageHere = isFundSide && isOwner && noCohortsYet && !inTable;

  return (
    <div className={`text-xs text-text-secondary flex flex-wrap gap-3 ${inTable ? "items-center" : "mt-2 items-end"}`} data-testid={`cohort-${connection.counterpart_id}`}>
      {editable ? (
        <>
          <SelectField
            label="Batch"
            // En la tabla la columna ya dice "Batch": la etiqueta sale del flujo (solo lector de pantalla) para que no sume el hueco entre etiqueta y campo y el select quede alineado con el resto de la fila.
            // `relative` ancla esa etiqueta (position absolute) a esta celda: sin él escapa del contenedor con scroll de la tabla y suma ancho al documento (395 px en un viewport de 390).
            className={inTable ? "relative w-field-md [&>label]:sr-only" : undefined}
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
        </>
      ) : (
        <span className="flex items-center gap-1">
          {!inTable && <Tags className={`shrink-0 ${styles.icon}`} aria-hidden="true" />}
          <span>
            {!inTable && "Batch: "}
            <span className="text-text">{current?.name ?? UNASSIGNED}</span>
          </span>
        </span>
      )}
      {canManageHere && (
        <Button size="sm" variant="ghost" icon={<Tags aria-hidden="true" />} onClick={onManage}>
          Gestionar batches
        </Button>
      )}
      {changedByStartup && <Badge>{CHANGED_BY_STARTUP_LABEL}</Badge>}
    </div>
  );
}
