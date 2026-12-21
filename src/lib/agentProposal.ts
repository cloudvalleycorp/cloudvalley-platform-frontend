import { aiCreditFailureFromBody, type CreditAudience } from "@/lib/aiCredits";
// Propuestas de escritura del Asistente emitidas por el servidor (contrato M5) y errores de la llamada.
// El cliente nunca confirma parámetros propios: manda proposal_id y el servidor ejecuta lo que guardó.

export type ProposalRef = { id: string; expiresAt: string | null };

/** proposal_id y proposal_expires_at del resultado de una herramienta de escritura pendiente, o null si no vinieron. */
export function proposalRef(result: Record<string, unknown> | undefined): ProposalRef | null {
  const id = result?.proposal_id;
  if (typeof id !== "string" || !id.trim()) return null;
  const exp = result?.proposal_expires_at;
  return { id, expiresAt: typeof exp === "string" && exp ? exp : null };
}

export const PROPOSAL_UNAVAILABLE_TEXT = "Esa propuesta ya no está disponible. Pídele al Asistente que la prepare de nuevo.";
const FORBIDDEN_CONFIRM_TEXT = "Solo el dueño de la startup puede confirmar esto.";

export type AgentFailure = {
  status: number | null;
  message: string;
  /** proposal_gone: venció, ya se usó o no existe (no se reintenta). forbidden: sin permiso. retry: vale volver a probar. */
  kind: "proposal_gone" | "forbidden" | "retry";
  /** El servidor rechazó por un código de créditos de IA: el panel vuelve a pedir el plan para reflejar el estado real. */
  credit?: boolean;
};

export function networkFailure(): AgentFailure {
  return { status: null, kind: "retry", message: "No pudimos conectarnos. Revisa tu conexión y prueba de nuevo." };
}

function retryAfterSeconds(res: Response, body: Record<string, unknown> | null): number | null {
  const fromBody = body?.retry_after_seconds ?? body?.retry_after;
  const raw = typeof fromBody === "number" ? fromBody : Number(res.headers.get("Retry-After"));
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

function waitText(seconds: number): string {
  if (seconds < 60) return "en unos segundos";
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  const hours = Math.ceil(minutes / 60);
  return `en ${hours} ${hours === 1 ? "hora" : "horas"}`;
}

/** Traduce una respuesta no-ok de /platform-agent a un motivo claro para mostrar. */
export async function agentFailureFromResponse(res: Response, ctx: { confirming: boolean; audience?: CreditAudience }): Promise<AgentFailure> {
  const status = res.status;
  let body: Record<string, unknown> | null = null;
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }
  // D99: consultas de IA. El código manda sobre el estado; cada rol ve su salida y nunca el tope de otra cuenta.
  const credit = aiCreditFailureFromBody(body, ctx.audience ?? "owner");
  if (credit) return { status, kind: credit.retryable ? "retry" : "forbidden", message: credit.message, credit: true };
  if (ctx.confirming && (status === 404 || status === 409 || status === 410)) {
    return { status, kind: "proposal_gone", message: PROPOSAL_UNAVAILABLE_TEXT };
  }
  if (status === 403) {
    return {
      status,
      kind: "forbidden",
      message: ctx.confirming ? FORBIDDEN_CONFIRM_TEXT : "No tienes permiso para hacer esto con el Asistente.",
    };
  }
  const serverText = typeof body?.error === "string" && /\s/.test(body.error.trim()) ? body.error : null;
  if (status === 429) {
    const wait = retryAfterSeconds(res, body);
    return {
      status,
      kind: "retry",
      message: wait
        ? `Llegaste al límite de uso del Asistente. Prueba de nuevo ${waitText(wait)}.`
        : (serverText ?? "Llegaste al límite de uso del Asistente. Prueba de nuevo más tarde."),
    };
  }
  if (status === 502 || status === 503) {
    return { status, kind: "retry", message: serverText ?? "El Asistente no está disponible en este momento. Prueba de nuevo en unos segundos." };
  }
  return { status, kind: "retry", message: serverText ?? "No se pudo consultar al Asistente. Prueba de nuevo." };
}
