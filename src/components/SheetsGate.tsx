import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { SHEETS_VISIBLE } from "@/lib/features";

/** Puerta de las pantallas de planillas (ADR-0072, D170): con el interruptor apagado los enlaces viejos llevan a /metrics. */
export function SheetsGate({ children }: { children: ReactNode }) {
  if (!SHEETS_VISIBLE) return <Navigate to="/metrics" replace />;
  return <>{children}</>;
}
