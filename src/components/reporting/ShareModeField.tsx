import { useId } from "react";
import { SHARE_MODE_HELP, SHARE_MODE_LABEL, type ShareMode } from "@/lib/financialReports";

const MODES: ShareMode[] = ["live", "fixed"];

type Props = {
  value: ShareMode | null;
  onChange: (mode: ShareMode) => void;
  disabled?: boolean;
  /** Quien no puede cambiar el modo (D57) lo ve como texto. */
  readOnly?: boolean;
  /** Nombre accesible del grupo cuando hay varios en la pantalla. */
  label?: string;
};

// D55: las dos formas de compartir un reporte, con su ayuda. Los nombres internos (live/fixed) no se muestran.
export function ShareModeField({ value, onChange, disabled, readOnly, label = "Modo del reporte" }: Props) {
  const name = useId();
  if (readOnly) {
    return (
      <p className="text-base text-text">
        <span className="text-text-secondary">{label}: </span>
        {value ? SHARE_MODE_LABEL[value] : "Sin modo elegido"}
      </p>
    );
  }
  return (
    <fieldset aria-label={label} className="space-y-2" disabled={disabled}>
      <legend className="sr-only">{label}</legend>
      {MODES.map((mode) => {
        const id = `${name}-${mode}`;
        return (
          <div key={mode} className="flex items-start gap-3 rounded-btn border border-border p-3 has-[:checked]:border-text">
            <input
              id={id}
              type="radio"
              name={name}
              className="mt-1 h-4 w-4 shrink-0"
              style={{ accentColor: "var(--btn-primary-bg)" }}
              checked={value === mode}
              onChange={() => onChange(mode)}
              aria-describedby={`${id}-help`}
            />
            <label htmlFor={id} className="flex-1 cursor-pointer">
              <span className="block text-base font-medium text-text">{SHARE_MODE_LABEL[mode]}</span>
              <span id={`${id}-help`} className="block text-xs text-text-secondary">
                {SHARE_MODE_HELP[mode]}
              </span>
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}
