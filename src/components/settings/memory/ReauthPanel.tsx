import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ds";
import { loginUrlFor } from "@/lib/memoria";
import { memoriaText } from "@/lib/memoriaText";
import styles from "./memory.module.css";

/**
 * Lleva el panel de reingreso a la vista y el foco a su acción. Devuelve `false` si no hay panel montado.
 * Se usa al montarse y otra vez cuando se cierra la confirmación que lo originó: Radix devuelve entonces el foco al disparador
 * (y desplaza el cuerpo hasta él), así que el panel tiene que volver a tomar scroll y foco DESPUÉS de ese cierre.
 */
export function focusReauthPanel(): boolean {
  const root = document.querySelector<HTMLElement>("[data-memory-reauth]");
  if (!root) return false;
  const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.scrollIntoView?.({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  root.querySelector<HTMLElement>("a[href], button")?.focus({ preventScroll: true });
  return true;
}

/**
 * Panel en línea de reautenticación (sección 4.4): lleva al ingreso (`reauth=1`) y vuelve a la página de origen sin consulta en la URL.
 * La intención no se guarda: la persona repite la acción. Sin borde propio.
 * Al aparecer se desplaza a la vista y lleva el foco a su acción: es un estado de error accionable y suele montarse al final de un cuerpo con scroll.
 * `newTabHint`: si hay un borrador o una propuesta en pantalla, el ingreso es un enlace real a otra pestaña (`noopener`) para no perderlo, y el texto lo avisa.
 */
export function ReauthPanel({ body = memoriaText.reauth_body, next = "/settings/memoria", newTabHint }: { body?: string; next?: string; newTabHint?: string }) {
  const navigate = useNavigate();
  const url = loginUrlFor(next, { reauth: true });
  useEffect(() => {
    focusReauthPanel();
  }, []);
  return (
    <div role="alert" className={`space-y-2 ${styles.reauthPanel}`} data-testid="memory-reauth" data-memory-reauth="">
      <p className="text-base font-medium text-text">{memoriaText.reauth_title}</p>
      <p className="text-base text-text-secondary">{body}</p>
      {newTabHint ? (
        // Enlace real: un bloqueador de ventanas no lo frena y se puede abrir con clic medio.
        <Button size="sm" variant="secondary" asChild>
          <a href={url} target="_blank" rel="noopener noreferrer">
            {memoriaText.reauth_action}
          </a>
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => navigate(url)}>
          {memoriaText.reauth_action}
        </Button>
      )}
      {newTabHint && <p className="text-sm text-text-secondary">{newTabHint}</p>}
    </div>
  );
}
