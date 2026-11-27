import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/FormField";
import { COHORT_NAME_MAX, FUND_COHORTS_KEY, activeCohorts, cohortNameError, createFundCohort, type FundCohort } from "@/lib/fundCohorts";

// Desplegable de cohortes ACTIVAS del fondo con "Sin cohorte" y, si `allowCreate`, "Crear cohorte" en línea.
// Los nombres son texto de un tercero: se pintan siempre como texto de React.

const CREATE_VALUE = "__create__";
const SELECT_CLASS = "block w-full h-11 rounded-md border border-border bg-background px-3 text-sm";

export function CohortPicker({
  id,
  label,
  cohorts,
  value,
  onChange,
  allowCreate = false,
  disabled = false,
  helpText,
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
}) {
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);
  const options = activeCohorts(cohorts);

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
      <FormField label={label} htmlFor={id} helpText={helpText}>
        <select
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
          className={SELECT_CLASS}
        >
          <option value="">Sin cohorte</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          {allowCreate && <option value={CREATE_VALUE}>Crear cohorte…</option>}
        </select>
      </FormField>
      {allowCreate && creating && (
        <div className="rounded-lg border border-border bg-surface p-3 space-y-2">
          <FormField label="Nombre de la cohorte nueva" htmlFor={`${id}-new`} helpText="Hasta 40 caracteres. Cada nombre es único en tu fondo." error={error ?? undefined}>
            <Input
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
              className="h-11"
            />
          </FormField>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setCreating(false); setError(null); setName(""); }}>
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={busy} onClick={() => void create()}>
              <Plus size={14} className="mr-1" aria-hidden="true" /> {busy ? "Creando…" : "Crear cohorte"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
