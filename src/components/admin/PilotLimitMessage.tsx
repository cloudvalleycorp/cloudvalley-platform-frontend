import type { ReactNode } from "react";

/** El límite total de conexiones se edita en Ajustes de la plataforma. Se abre aparte para no perder lo escrito en el diálogo. */
export const PILOT_LIMIT_PATH = "/admin/plans?block=seats";
export const PILOT_LIMIT_LINK_LABEL = "Abrir el límite (pestaña nueva)";

/** El texto lo arma el servidor; aquí solo se suma el enlace cuando el rechazo es por ese límite. */
export function withPilotLimitLink(message: string, code: unknown): ReactNode {
  if (code !== "pilot_cap_exceeded") return message;
  return (
    <>
      {message}{" "}
      <a href={PILOT_LIMIT_PATH} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:no-underline">
        {PILOT_LIMIT_LINK_LABEL}
      </a>
    </>
  );
}
