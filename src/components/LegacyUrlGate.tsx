import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { normalizeLegacySearch } from "@/lib/legacyUrlParams";

/**
 * Reescribe (con replace) una URL con parámetros viejos en español al nombre nuevo antes de montar la pantalla,
 * para que ningún componente lea nunca un nombre viejo. LEGACY_REMOVE_AFTER_MIGRATION: ver `legacyUrlParams.ts`.
 */
export function LegacyUrlGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  // Un pathname que empieza con "//" apunta a otro origen: reescribirlo lanzaría SecurityError. No se toca.
  if (pathname.startsWith("//")) return <>{children}</>;
  const next = normalizeLegacySearch(search);
  if (next !== null) return <Navigate to={`${pathname}${next}${hash}`} replace />;
  return <>{children}</>;
}
