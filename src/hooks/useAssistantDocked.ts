import { useEffect } from "react";

/** Id del panel del Asistente: lo usa el botón de la barra (aria-controls). Solo hay un panel montado a la vez. */
export const ASSISTANT_PANEL_ID = "asistente-panel";

/**
 * Marca en <body> que el panel del Asistente está abierto (clase `agent-panel-open`). Es el único estado que leen
 * index.css (le corre el margen al contenido que va debajo de la barra superior) y BulkSelectionBar.module.css, para
 * que funcione sin importar en qué punto del árbol se monte el panel (AppLayout o el propio de ReportEditor).
 */
export function useAssistantDocked(open: boolean) {
  useEffect(() => {
    document.body.classList.toggle("agent-panel-open", open);
    return () => {
      document.body.classList.remove("agent-panel-open");
    };
  }, [open]);
}
