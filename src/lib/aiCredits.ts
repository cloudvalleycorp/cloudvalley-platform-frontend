import { PLAN_CONTACT_EMAIL, PLATFORM_SETTINGS_NAME, formatPlanDate } from "@/lib/plans";
import { ASSISTANT_UNAVAILABLE_FUND } from "@/lib/planCopy";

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

/** Sin cuota o sin dato del servidor: no se habla de configuración ni de créditos. */
export const AI_UNAVAILABLE_MESSAGE = `La IA no está disponible en tu cuenta por ahora. Escríbenos a ${PLAN_CONTACT_EMAIL}.`;

/**
 * D191: el tope de IA de los fondos es una definición única del admin; el fondo no lo gestiona. Un solo texto para
 * "tope agotado o en 0" del fondo (panel, "Tu plan" y aviso de error). La startup no cambia. "Sin definición cargada" usa ASSISTANT_UNAVAILABLE_FUND.
 */
export const AI_EXHAUSTED_MESSAGE = "Se acabaron tus consultas de este mes. Se renuevan el día 1.";

/** Texto del fondo cuando el Asistente no se ofrece: tope agotado o en 0, o sin definición cargada. */
export function fundAssistantBlockedText(state: string | null | undefined): string {
  return state === "exhausted" ? AI_EXHAUSTED_MESSAGE : ASSISTANT_UNAVAILABLE_FUND;
}

export type AssistantBlock = { message: string; /** El fondo tiene botón "Escribir al equipo". */ contact: boolean };

/**
 * Qué se muestra en lugar de la caja del Asistente del FONDO cuando `get-plan.ai_credits` ya dice que no hay consultas:
 * `exhausted` (tope en 0 o gastado) o `not_configured`. D191 y ADR-0102: sin efecto para la startup ni el admin (null: queda la caja y manda el servidor).
 */
export function assistantCreditsBlock(state: string | null | undefined, audience: CreditAudience): AssistantBlock | null {
  if (audience !== "fund" || (state !== "exhausted" && state !== "not_configured")) return null;
  return { message: fundAssistantBlockedText(state), contact: true };
}

export type AiCreditFailure = { code: AiCreditCode; message: string; retryable: boolean };

export function aiCreditFailure(code: AiCreditCode, audience: CreditAudience): AiCreditFailure {
  switch (code) {
    case "credits_exhausted": {
      if (audience === "fund") return { code, message: AI_EXHAUSTED_MESSAGE, retryable: false };
      if (audience === "admin") return { code, message: `Se agotaron las consultas de IA del mes. Se renuevan el día 1. El tope se ajusta en ${PLATFORM_SETTINGS_NAME}.`, retryable: false };
      const base = "Ya usaste tus consultas de IA de este mes. Se renuevan el día 1.";
      const exit =
        audience === "member"
          ? " Mientras tanto puedes seguir cargando y consultando datos sin IA. Lo gestiona el dueño de la startup."
          : ` Mientras tanto puedes seguir cargando y consultando datos sin IA. Para ampliar, escríbenos a ${PLAN_CONTACT_EMAIL}.`;
      return { code, message: base + exit, retryable: false };
    }
    case "ai_credits_not_configured":
      return {
        code,
        message:
          audience === "admin"
            ? `El Asistente no está disponible por ahora: el tope mensual de IA de esta cuenta no está cargado. Se carga en ${PLATFORM_SETTINGS_NAME}.`
            : audience === "fund"
              ? ASSISTANT_UNAVAILABLE_FUND
              : AI_UNAVAILABLE_MESSAGE,
        retryable: false,
      };
    case "ai_credits_check_failed":
      return { code, message: "No pudimos verificar tus consultas de IA en este momento. Inténtalo de nuevo en unos segundos.", retryable: true };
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

/** Línea de uso del mes (texto plano, mismo copy que el medidor). */
export function describeAiUsage(c: AiCreditsView, showNumbers: boolean): string {
  if (c.state === "exempt") return "Tu cuenta no tiene tope mensual de IA.";
  const m = aiMeterModel(c, showNumbers ? "owner" : "member");
  return [m.summary, m.note].filter(Boolean).join(" ");
}

// ---------------------------------------------------------------------------
// Medidor de consumo de IA (UsageMeter)
// ---------------------------------------------------------------------------

const UTC_MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2026-12-01T00:00:00+00:00" -> "1 de diciembre de 2026 a las 00:00 UTC". Se arma en UTC, no depende del huso del navegador. */
export function formatUtcDateTime(iso: string | null | undefined): string | null {
  if (typeof iso !== "string") return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} de ${UTC_MONTHS[d.getUTCMonth()]} de ${d.getUTCFullYear()} a las ${hh}:${mm} UTC`;
}

/** Salida cuando el cupo se acaba: el dueño y el fondo escriben al equipo; el miembro de una startup lo gestiona con el dueño. */
export function aiContactSentence(audience: CreditAudience): string {
  return audience === "member" ? "Lo gestiona el dueño de la startup." : `Si necesitas más, escríbenos a ${PLAN_CONTACT_EMAIL}.`;
}

export type AiMeterModel = {
  /** Con false no hay nada que mostrar (cuenta exenta de tope). */
  visible: boolean;
  used: number | null;
  limit: number | null;
  notConfigured: boolean;
  summary: string;
  /** Nombre de la barra: "Usaste X de Y consultas de IA este mes" cuando hay cifras. */
  label: string;
  /** Qué hacer cuando el cupo está cerca o agotado. Puede nombrar PLAN_CONTACT_EMAIL (se muestra como enlace). */
  note: string | null;
};

/**
 * Texto del medidor de IA. `audience` decide la salida: el dueño y el fondo escriben al equipo; un miembro de startup
 * sabe que el cupo lo gestiona el dueño. Las cifras son las del servidor: sin ellas no se infiere nada.
 */
export function aiMeterModel(c: AiCreditsView, audience: CreditAudience): AiMeterModel {
  const renews = formatUtcDateTime(c.renews_at);
  const renewOn = renews ? `el ${renews}` : "el día 1";
  const hasNumbers = typeof c.used === "number" && typeof c.limit === "number";
  const base = { visible: true, used: null, limit: null, notConfigured: false, note: null as string | null, label: "Consultas de IA de este mes" };
  const num = (n: number) => n.toLocaleString("es-AR");
  switch (c.state) {
    case "exempt":
      return { ...base, visible: false, summary: "" };
    case "ok": {
      if (!hasNumbers) return { ...base, summary: `Quedan consultas de IA este mes. Se renuevan ${renewOn}.` };
      const used = c.used as number;
      const limit = c.limit as number;
      const left = Math.max(0, typeof c.remaining === "number" ? c.remaining : limit - used);
      const label = `Usaste ${num(used)} de ${num(limit)} consultas de IA este mes`;
      if (limit > 0 && used / limit >= AI_USAGE_WARN_RATIO) {
        return { ...base, used, limit, label, summary: `Te quedan pocas consultas de IA este mes (${num(left)}). Se renuevan ${renewOn}.`, note: aiContactSentence(audience) };
      }
      const summary = left === 1 ? `Te queda 1 consulta de IA este mes. Se renueva ${renewOn}.` : `Te quedan ${num(left)} consultas de IA este mes. Se renuevan ${renewOn}.`;
      return { ...base, used, limit, label, summary };
    }
    case "exhausted": {
      const numbers = hasNumbers ? { used: c.used as number, limit: c.limit as number } : { used: null, limit: null };
      const label = hasNumbers ? `Usaste ${num(numbers.used as number)} de ${num(numbers.limit as number)} consultas de IA este mes` : base.label;
      if (audience === "fund") return { ...base, ...numbers, label, summary: AI_EXHAUSTED_MESSAGE };
      return audience === "member"
        ? { ...base, ...numbers, label, summary: `Ya usaste tus consultas de IA de este mes. Se renuevan ${renewOn}.`, note: aiContactSentence(audience) }
        : { ...base, ...numbers, label, summary: `Ya usaste tus consultas de IA de este mes. Se renuevan ${renewOn}, o escríbenos a ${PLAN_CONTACT_EMAIL} para ampliar.` };
    }
    default:
      // not_configured, unavailable y check_failed: sin barra ni cifras, y sin hablar de configuración.
      return { ...base, notConfigured: true, summary: AI_UNAVAILABLE_MESSAGE };
  }
}
