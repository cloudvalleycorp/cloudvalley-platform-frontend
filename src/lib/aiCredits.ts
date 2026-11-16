import { PLAN_CONTACT_EMAIL, formatPlanDate } from "@/lib/plans";

// Tope mensual de IA (D99, D100). Contrato: `task-d99-backend-report.md`. Un crédito por consulta de IA; el pozo es de la
// cuenta (startup o fondo) y se renueva el día 1. Textos de tú (D104). Nunca se muestran topes ni usos de otras partes.

export const AI_CREDIT_CODES = ["credits_exhausted", "ai_credits_not_configured", "ai_credits_check_failed", "ai_credits_account_unresolved"] as const;
export type AiCreditCode = (typeof AI_CREDIT_CODES)[number];

export function isAiCreditCode(code: unknown): code is AiCreditCode {
  return typeof code === "string" && (AI_CREDIT_CODES as readonly string[]).includes(code);
}

/** Quién mira: cambia la salida que se ofrece (qué puede hacer cada rol). */
export type CreditAudience = "owner" | "member" | "fund" | "admin";

export function creditAudience(role: string | null | undefined, isOwner: boolean | null | undefined): CreditAudience {
  if (role === "admin") return "admin";
  if (role === "investor") return "fund";
  return isOwner ? "owner" : "member";
}

export type AiCreditFailure = { code: AiCreditCode; message: string; retryable: boolean };

export function aiCreditFailure(code: AiCreditCode, audience: CreditAudience): AiCreditFailure {
  switch (code) {
    case "credits_exhausted": {
      const base = "Se agotaron los créditos de IA del mes. Se renuevan el día 1.";
      const exit =
        audience === "owner"
          ? ` Mientras tanto puedes seguir cargando y consultando datos sin IA. Para ampliar el cupo, escríbenos a ${PLAN_CONTACT_EMAIL}.`
          : audience === "member"
            ? " Mientras tanto puedes seguir cargando y consultando datos sin IA. El cupo lo gestiona el dueño de la startup."
            : audience === "fund"
              ? ` Para ampliar el cupo del fondo, escríbenos a ${PLAN_CONTACT_EMAIL}.`
              : " El tope se ajusta en Planes y datos.";
      return { code, message: base + exit, retryable: false };
    }
    case "ai_credits_not_configured":
      return {
        code,
        message: audience === "admin" ? "El Asistente no está disponible por ahora: el tope mensual de IA de esta cuenta no está cargado. Se carga en Planes y datos." : "El Asistente no está disponible por ahora.",
        retryable: false,
      };
    case "ai_credits_check_failed":
      return { code, message: "No pudimos verificar los créditos de IA en este momento. Inténtalo de nuevo en unos segundos.", retryable: true };
    case "ai_credits_account_unresolved":
      return {
        code,
        message: audience === "admin" ? "Para usar el Asistente, primero selecciona una startup." : "No puedes usar el Asistente en esta pantalla.",
        retryable: false,
      };
  }
}

/** Lee `code` de una respuesta de error ya parseada y devuelve el aviso de créditos, o null si no es de créditos. */
export function aiCreditFailureFromBody(body: unknown, audience: CreditAudience): AiCreditFailure | null {
  const code = (body as { code?: unknown } | null | undefined)?.code;
  return isAiCreditCode(code) ? aiCreditFailure(code, audience) : null;
}

/** Códigos de `analyze-workbook` en `ai.error.code` / `ai.status=failed` cuando faltan créditos. */
export function isWorkbookCreditCode(code: unknown): boolean {
  return code === "ai_credits_exhausted" || code === "ai_credits_unavailable";
}

export const WORKBOOK_AI_UNAVAILABLE =
  "La lectura asistida no está disponible por ahora. Los datos ya están leídos y puedes seguir: puedes asignar a mano los nombres de las filas.";

// ---------------------------------------------------------------------------
// Uso del mes en "Tu plan" (`get-plan.ai_credits`)
// ---------------------------------------------------------------------------

export type AiCreditsView = {
  // "exempt" lo devuelve el backend para admin (sin tope). "unavailable" está reservado y todavía no se emite.
  state: "ok" | "exhausted" | "not_configured" | "check_failed" | "exempt" | "unavailable";
  used?: number | null;
  limit?: number | null;
  remaining?: number | null;
  renews_at?: string | null;
};

/** Umbral desde el cual el dueño recibe el aviso de cupo por agotarse. */
export const AI_USAGE_WARN_RATIO = 0.8;

/** Línea de uso del mes. El dueño ve las cifras y la salida; quien no es dueño, solo el estado y la renovación (D99). */
export function describeAiUsage(c: AiCreditsView, showNumbers: boolean): string {
  const renews = formatPlanDate(c.renews_at ?? null);
  switch (c.state) {
    case "ok": {
      if (!(showNumbers && typeof c.used === "number" && typeof c.limit === "number")) return "Quedan consultas de IA este mes. Se renuevan el día 1.";
      const base = `Has usado ${c.used.toLocaleString("es-AR")} de ${c.limit.toLocaleString("es-AR")} consultas de IA este mes. Se renuevan el día 1.`;
      if (c.limit > 0 && c.used / c.limit >= AI_USAGE_WARN_RATIO) {
        const left = Math.max(0, typeof c.remaining === "number" ? c.remaining : c.limit - c.used);
        return `${base} Te quedan ${left.toLocaleString("es-AR")} consultas este mes. Si necesitas más, escríbenos a ${PLAN_CONTACT_EMAIL}.`;
      }
      return base;
    }
    case "exhausted":
      return `Se agotaron las consultas de IA de este mes. Se renuevan el ${renews ?? "día 1"}.${showNumbers ? ` Si necesitas más, escríbenos a ${PLAN_CONTACT_EMAIL}.` : ""}`;
    case "not_configured":
      return showNumbers
        ? "Tu cupo mensual de IA todavía no está configurado. Escríbenos y lo activamos."
        : "Tu cupo mensual de IA todavía no está configurado.";
    case "exempt":
      return "Tu cuenta no tiene tope mensual de IA.";
    case "unavailable":
      return "El Asistente no está disponible por ahora.";
    default:
      return "No pudimos verificar tu uso de IA en este momento.";
  }
}
