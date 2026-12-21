import type { AiCreditsView } from "@/lib/aiCredits";

/**
 * ¿Se puede ofrecer el Asistente en "Tu plan"? Sale de `get-plan.ai_credits`. Sin el campo (backend anterior) se asume disponible.
 * Sin cupo cargado o reservado: no disponible. Solo para el FONDO (D191), agotado con limit 0 (tope en 0) también es no disponible; para la startup agotado sigue "disponible" (medidor). Agotado con limit>0 sigue "disponible". Si la verificación falló no se afirma ni lo uno ni lo otro.
 */
export function assistantState(credits: AiCreditsView | null | undefined, audience?: "fund"): "available" | "unavailable" | "unverified" {
  if (credits?.state === "not_configured" || credits?.state === "unavailable") return "unavailable";
  if (audience === "fund" && credits?.state === "exhausted" && credits.limit === 0) return "unavailable";
  if (credits?.state === "check_failed") return "unverified";
  return "available";
}
