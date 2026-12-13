import { useCallback, useRef } from "react";

/**
 * Los diálogos de la app se abren por estado, sin DialogTrigger: Radix no tiene a quién devolver el foco al cerrar y lo deja en <body>.
 * Este hook guarda el elemento activo al abrir y lo devuelve al cerrar. Si ese elemento ya no existe (un ítem de menú que se desmontó),
 * devuelve el foco al botón del menú que lo abrió. Reglas: WCAG 2.4.3 (orden del foco) y patrón de diálogo de WAI-ARIA.
 *
 * Se llama desde un componente que se monta DENTRO del portal (solo existe con el diálogo abierto) y captura durante el render:
 * un campo con autoFocus roba el foco en el commit, antes de cualquier efecto, y entonces Radix ni siquiera dispara onOpenAutoFocus.
 */
type Opener = { el: HTMLElement | null; menuTriggerId: string | null };

function describeOpener(el: Element | null): Opener {
  if (!(el instanceof HTMLElement) || el === document.body) return { el: null, menuTriggerId: null };
  const menu = el.closest('[role="menu"]');
  return { el, menuTriggerId: menu?.getAttribute("aria-labelledby") ?? null };
}

export function useRestoreFocus(onCloseAutoFocus?: (e: Event) => void) {
  const opener = useRef<Opener>();
  if (!opener.current) opener.current = describeOpener(document.activeElement);

  return useCallback(
    (e: Event) => {
      onCloseAutoFocus?.(e);
      if (e.defaultPrevented) return;
      e.preventDefault();
      const { el, menuTriggerId } = opener.current!;
      const fallback = menuTriggerId ? document.getElementById(menuTriggerId) : null;
      const target = el?.isConnected ? el : fallback;
      target?.focus();
    },
    [onCloseAutoFocus],
  );
}
