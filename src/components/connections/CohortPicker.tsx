import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button, SelectField, TextField } from "@/components/ds";
import { COHORT_NAME_MAX, FUND_COHORTS_KEY, activeCohorts, cohortNameError, createFundCohort, type FundCohort } from "@/lib/fundCohorts";

// Desplegable de batches ACTIVOS del fondo con "Sin batch" y, si `allowCreate`, "Crear batch" en línea.
// Los nombres son texto de un tercero: se pintan siempre como texto de React.

const CREATE_VALUE = "__create__";

export function CohortPicker({
  id,
  label,
  cohorts,
  value,
  onChange,
  allowCreate = false,
  disabled = false,
  helpText,
  onCreatingChange,
}: {
  id: string;
  label: string;
  cohorts: FundCohort[] | undefined;
  /** Id de la cohorte elegida o "" para "Sin cohorte". */
  value: string;
  onChange: (cohortId: string) => void;
  allowCreate?: boolean;
  disabled?: boolean;
  helpText?: string;
  /** Avisa si el panel "Crear batch" está abierto: lo escrito ahí aún no cambió `value`. */
  onCreatingChange?: (creating: boolean) => void;
}) {
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);
  const options = activeCohorts(cohorts);
  const creatingChange = useRef(onCreatingChange);
  creatingChange.current = onCreatingChange;
  useEffect(() => {
    creatingChange.current?.(creating);
  }, [creating]);
  useEffect(() => () => creatingChange.current?.(false), []);

  const create = async () => {
    if (inflight.current) return;
    const local = cohortNameError(name);
    if (local) return setError(local);
    inflight.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await createFundCohort(name);
      if (!res.ok || !res.data) return setError(res.message);
      await qc.invalidateQueries({ queryKey: FUND_COHORTS_KEY });
      onChange(res.data.id);
      setCreating(false);
      setName("");
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <SelectField
        label={label}
        hint={helpText}
        id={id}
        value={creating ? CREATE_VALUE : value}
        disabled={disabled}
        onChange={(e) => {
          if (e.target.value === CREATE_VALUE) {
            setCreating(true);
            return;
          }
          setCreating(false);
          onChange(e.target.value);
        }}
      >
        <option value="">Sin batch</option>
        {options.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        {allowCreate && <option value={CREATE_VALUE}>Crear batch…</option>}
      </SelectField>
      {allowCreate && creating && (
        <div className="rounded-card border border-border bg-surface-sidebar p-3 space-y-3">
          <TextField
            label="Nombre del batch nuevo"
            hint={'Incluye el año en el nombre, por ejemplo "Batch 1 2026". Hasta 40 caracteres.'}
            error={error ? <span role="alert">{error}</span> : undefined}
            id={`${id}-new`}
            value={name}
            maxLength={COHORT_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void create();
              }
            }}
          />
          <div className="flex items-center justify-end gap-3">
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setCreating(false); setError(null); setName(""); }}>
              Cancelar
            </Button>
            <Button size="sm" icon={<Plus aria-hidden="true" />} disabled={busy} onClick={() => void create()}>
              {busy ? "Creando…" : "Crear batch"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
