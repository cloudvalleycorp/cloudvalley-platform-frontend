import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

// INV-46: al entrar a otra página el scroll vuelve arriba. React Router no lo hace solo, y el
// contenedor `#main-content` también puede scrollear. No toca atrás/adelante (POP, el navegador
// restaura), ni los enlaces con ancla (#), ni los cambios solo de query (pestañas, filtros).
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType === "POP" || hash) return;
    window.scrollTo(0, 0);
    document.getElementById("main-content")?.scrollTo?.(0, 0);
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
