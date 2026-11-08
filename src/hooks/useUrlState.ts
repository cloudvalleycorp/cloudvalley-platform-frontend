import { useCallback, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

/**
 * Estado de vista en la URL (reglas 1, 2, 5 y 6 de "Deep links y URL").
 * - `replace: false` (por defecto) agrega una entrada al historial: pestañas y modos.
 * - `replace: true` reemplaza la entrada: filtros y búsqueda.
 * Un valor igual al por defecto se quita de la URL. Un valor fuera de `allowed` se trata como inválido:
 * devuelve el por defecto y `invalid` trae el valor recibido para que la pantalla lo avise.
 */
export function useUrlState<T extends string>(
  name: string,
  defaultValue: T,
  options: { allowed?: readonly T[]; replace?: boolean; notice?: (invalidValue: string) => string } = {},
): [T, (next: T, opts?: { replace?: boolean }) => void, { invalid: string | null }] {
  const { allowed, replace = false, notice } = options;
  const [params, setParams] = useSearchParams();
  const raw = params.get(name);
  const isValid = raw !== null && (!allowed || (allowed as readonly string[]).includes(raw));
  const value = (isValid ? raw : defaultValue) as T;
  const invalid = raw !== null && !isValid ? raw : null;

  // Regla 9: un valor inválido muestra el por defecto con un aviso concreto (una vez por valor).
  useEffect(() => {
    if (invalid !== null && notice) toast.info(notice(invalid));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalid]);

  const set = useCallback(
    (next: T, opts?: { replace?: boolean }) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next === defaultValue || next === "") p.delete(name);
          else p.set(name, next);
          return p;
        },
        { replace: opts?.replace ?? replace },
      );
    },
    [name, defaultValue, replace, setParams],
  );

  return [value, set, { invalid }];
}

/** Cambia varios params a la vez (una sola entrada de historial). `null` quita el param. */
export function useUrlPatch(): (patch: Record<string, string | null>, opts?: { replace?: boolean }) => void {
  const [, setParams] = useSearchParams();
  return useCallback(
    (patch, opts) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === "") p.delete(k);
            else p.set(k, v);
          }
          return p;
        },
        { replace: opts?.replace ?? false },
      );
    },
    [setParams],
  );
}

/**
 * Panel o diálogo que representa una tarea (compartir, actividad): abre con `?panel=<valor>`.
 * Abrir hace push (Atrás lo cierra); cerrar reemplaza la entrada. Recargar o compartir el enlace lo reabre.
 */
export function useUrlPanel(value: string): [boolean, (open: boolean) => void] {
  const [params, setParams] = useSearchParams();
  const open = params.get("panel") === value;
  const setOpen = useCallback(
    (next: boolean) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next) p.set("panel", value);
          else if (p.get("panel") === value) p.delete("panel");
          return p;
        },
        { replace: !next },
      );
    },
    [value, setParams],
  );
  return [open, setOpen];
}
