import { useCallback, useEffect, useState } from "react";

// Clave única con que se recuerda que la guía de primer uso se ocultó (la usan la guía y el Dashboard).
export const firstUseGuideHiddenKey = (companyId: string) => `cv_first_use_guide_hidden:${companyId}`;

const HIDDEN_EVENT = "cv:first-use-guide-hidden";

function readHidden(companyId: string): boolean {
  try {
    return localStorage.getItem(firstUseGuideHiddenKey(companyId)) === "1";
  } catch {
    return false;
  }
}

/**
 * Estado compartido de "Ocultar guía": lo lee de localStorage y se sincroniza en la misma sesión entre quien
 * la oculta (FirstUseGuide) y quien depende de ella (Dashboard), aunque localStorage no esté disponible.
 */
export function useFirstUseGuideHidden(companyId: string | null): [boolean, () => void] {
  const [hidden, setHidden] = useState(() => (companyId ? readHidden(companyId) : false));

  useEffect(() => {
    setHidden(companyId ? readHidden(companyId) : false);
    if (!companyId) return;
    const onHidden = (e: Event) => {
      if ((e as CustomEvent<string>).detail === companyId) setHidden(true);
    };
    window.addEventListener(HIDDEN_EVENT, onHidden);
    return () => window.removeEventListener(HIDDEN_EVENT, onHidden);
  }, [companyId]);

  const hide = useCallback(() => {
    if (!companyId) return;
    setHidden(true);
    try {
      localStorage.setItem(firstUseGuideHiddenKey(companyId), "1");
    } catch {
      // sin localStorage la guía se oculta igual en esta sesión
    }
    window.dispatchEvent(new CustomEvent(HIDDEN_EVENT, { detail: companyId }));
  }, [companyId]);

  return [hidden, hide];
}
