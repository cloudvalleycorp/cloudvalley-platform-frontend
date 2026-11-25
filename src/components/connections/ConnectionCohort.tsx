import { useRef, useState } from "react";
import { toast } from "sonner";
import { Tag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CHANGED_BY_STARTUP_LABEL, activeCohorts, setConnectionCohort, setMyCohort, type FundCohort } from "@/lib/fundCohorts";
import type { Connection } from "@/lib/connections";

// Cohorte de una conexión activa.
// - Lado fondo: "Cohorte del fondo". El dueño la edita en línea; el miembro la ve. Si la última edición la hizo la startup, se avisa.
// - Lado startup: su cohorte en ese fondo. Solo el dueño de la startup la cambia, entre las cohortes activas de ESE fondo (las manda el servidor).
// El nombre es texto de un tercero: se muestra siempre como texto de React, nunca como HTML. La etiqueta no sale de este par fondo-startup.

const SELECT_CLASS = "h-11 w-full sm:w-56 rounded-md border border-border bg-background px-3 text-sm";

export function ConnectionCohort({
  connection,
  isFundSide,
  isOwner,
  fundCohorts,
  onChanged,
}: {
  connection: Connection;
  isFundSide: boolean;
  isOwner: boolean;
  /** Lista del propio fondo (solo lado fondo). */
  fundCohorts: FundCohort[] | undefined;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);

  const current = isFundSide ? connection.fund_cohort ?? null : connection.my_cohort ?? null;
  const options = isFundSide ? activeCohorts(fundCohorts).map((c) => ({ id: c.id, name: c.name })) : connection.cohort_options ?? [];
  // La cohorte archivada que ya tiene la conexión sigue visible, aunque ya no se pueda elegir para otra.
  const withCurrent = current && !options.some((o) => o.id === current.id) ? [...options, { id: current.id, name: current.name }] : options;

  // Sin cohortes en el fondo y sin etiqueta puesta: no hay nada que mostrar ni elegir.
  if (!current && options.length === 0 && !(isFundSide && isOwner)) return null;

  const change = async (cohortId: string) => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    try {
      const value = cohortId || null;
      const res = isFundSide ? await setConnectionCohort(connection.counterpart_id, value) : await setMyCohort(connection.counterpart_id, value);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(value ? "Cohorte actualizada." : "Cohorte quitada.");
      onChanged();
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  const label = isFundSide ? "Cohorte del fondo" : "Tu cohorte en este fondo";
  const selectId = `cohort-${connection.connection_id}`;
  const changedByStartup = isFundSide && !!connection.fund_cohort?.changed_by;

  return (
    <div className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2 gap-y-1" data-testid={`cohort-${connection.counterpart_id}`}>
      <Tag size={11} strokeWidth={1.5} aria-hidden="true" />
      {isOwner && (isFundSide || options.length > 0) ? (
        <>
          <span>{label}</span>
          <select
            id={selectId}
            value={current?.id ?? ""}
            disabled={busy}
            onChange={(e) => void change(e.target.value)}
            aria-label={`${label} de ${connection.counterpart_name}`}
            className={SELECT_CLASS}
          >
            <option value="">Sin cohorte</option>
            {withCurrent.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </>
      ) : (
        <span>
          {label}: <span className="text-foreground">{current?.name ?? "Sin cohorte"}</span>
        </span>
      )}
      {changedByStartup && <Badge variant="outline">{CHANGED_BY_STARTUP_LABEL}</Badge>}
    </div>
  );
}
