import { track } from "@/lib/analytics";
import { useState } from "react";
import {
  PLATFORM_AGENT_URL,
  type PlatformAgentSurface,
  type PlatformAgentUiContext,
  type PlatformAgentMetricFields,
  type FormulaSyntaxEntry,
  type PlatformAgentResponse,
  type ReportProposal,
} from "@/lib/aiInsights";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { creditAudience } from "@/lib/aiCredits";
import { agentFailureFromResponse, networkFailure, type AgentFailure } from "@/lib/agentProposal";
import { loginUrlWithNext } from "@/lib/financialData";
import type { SectionNotesFields } from "@/lib/reportSectionNotes";

export type AskResult = { ok: true; response: PlatformAgentResponse } | { ok: false; failure: AgentFailure };

// Surfaces cross-company (investor, sin un companyId singular — ver
// company_ids opcional más abajo). Bug real encontrado en vivo 2026-08-24:
// al agregar las 4 superficies nuevas del rediseño (investor_overview/
// reporting/data_room/tasks) a aiInsights.ts, este set se quedó con solo
// "investor_portfolio" — el guard de abajo bloqueaba el pedido en silencio
// (ni siquiera llamaba a fetch) para las 4 nuevas, porque companyId es null
// en todas ellas igual que en investor_portfolio.
const CROSS_COMPANY_SURFACES: PlatformAgentSurface[] = [
  "investor_portfolio",
  "investor_overview",
  "investor_reporting",
  "investor_data_room",
  "investor_tasks",
  // Admin — sobre toda la plataforma, nunca una company puntual.
  "admin_dashboard",
];

export type AskOptions = {
  uiContext: PlatformAgentUiContext;
  formulaSyntax?: FormulaSyntaxEntry[];
  confirmWrite?: boolean;
  // Confirmación con la propuesta emitida por el servidor (contrato M5): el servidor ejecuta solo los
  // parámetros que guardó, así que con proposalId no se reenvían metricFields/reportFields/notesFields.
  proposalId?: string;
  // Reintenta el mismo pedido forzando la creación aunque exista una
  // métrica equivalente — ver "duplicado detectado" en PlatformAgentPanel.tsx.
  confirmDuplicate?: boolean;
  metricFields?: PlatformAgentMetricFields;
  // Confirmación de create-report-from-proposal: name/period/sections van
  // tal cual vinieron en result.proposed. Sin question, sin report_id.
  reportFields?: ReportProposal;
  // Confirmación de una nota de sección (set-report-section-notes): se reenvían
  // exactos los campos de la propuesta, incluido expected_updated_at.
  notesFields?: SectionNotesFields;
  // Solo para confirmar add-metric-to-report — el reporte YA existente al
  // que se agrega la métrica (uiContext.selectedReportId en report_editor).
  reportId?: string;
  // "Nueva conversación" — backend persiste el historial solo (cambio de
  // contrato 2026-08-10), esto le pide arrancar de cero. Superado por
  // conversation_id/new_conversation si el caller ya migró al historial de
  // chats múltiples (ver PlatformAgentPanel.tsx) — se puede seguir usando
  // solo para quien no migró, no son mutuamente excluyentes a nivel tipo.
  resetConversation?: boolean;
  // Historial de chats múltiples (contrato 2026-09-11). conversationId: el
  // chat al que pertenece esta pregunta (ausente en la primera pregunta de
  // uno nuevo). newConversation:true en esa primera pregunta. Omitir ambos
  // mantiene el comportamiento viejo (un solo hilo continuo).
  conversationId?: string;
  newConversation?: boolean;
  // Solo surface "investor_portfolio" (cambio de contrato 2026-08-15):
  // acota la pregunta a estas companies del portfolio. Ausente/vacío = todo
  // el portfolio conectado del fondo.
  companyIds?: string[];
};

/**
 * CAPA: AI Integration Layer — punto de entrada único al agente operativo
 * (POST /platform-agent). Reemplaza los viejos flujos puntuales
 * (generate-formula/explain-metric/ask-metrics-question/suggest-metrics):
 * el agente no solo puede responder, puede escribir una métrica (con
 * confirm_write explícito del usuario) o crear un reporte directamente
 * cuando el pedido no es ambiguo. Ver PlatformAgentPanel.tsx.
 */
export function usePlatformAgent(companyId: string | null, surface: PlatformAgentSurface) {
  const [asking, setAsking] = useState(false);
  const auth = useOptionalAuth();

  // Devuelve el resultado o el motivo del fallo: el panel muestra el motivo y conserva lo que la persona escribió.
  // Un 401 lleva a /login conservando el destino (?next=).
  const ask = async (question: string, opts: AskOptions): Promise<AskResult> => {
    // Las surfaces cross-company no tienen un companyId singular, así que no
    // bloquean acá (company_ids es opcional, ver abajo). El resto de
    // surfaces sí necesita un companyId real.
    if (!companyId && !CROSS_COMPANY_SURFACES.includes(surface)) {
      return { ok: false, failure: { status: null, kind: "retry", message: "Todavía no hay una startup seleccionada para consultar." } };
    }
    setAsking(true);
    try {
      const res = await fetch(PLATFORM_AGENT_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Confirmado y desplegado 2026-09-21 (Bloque 6): admin_dashboard
          // es el único surface que necesita domain explícito — el resto lo
          // infiere backend del propio valor de surface.
          ...(surface === "admin_dashboard" ? { domain: "admin" } : {}),
          ...(companyId ? { company_id: companyId } : {}),
          surface,
          uiContext: opts.uiContext,
          ...(question.trim() ? { question: question.trim() } : {}),
          ...(opts.resetConversation ? { reset_conversation: true } : {}),
          ...(opts.conversationId ? { conversation_id: opts.conversationId } : {}),
          ...(opts.newConversation ? { new_conversation: true } : {}),
          ...(opts.formulaSyntax ? { formula_syntax: opts.formulaSyntax } : {}),
          ...(opts.confirmWrite ? { confirm_write: true } : {}),
          ...(opts.proposalId ? { proposal_id: opts.proposalId } : {}),
          ...(opts.confirmDuplicate ? { confirm_duplicate: true } : {}),
          ...(opts.reportId ? { report_id: opts.reportId } : {}),
          ...(opts.companyIds && opts.companyIds.length > 0 ? { company_ids: opts.companyIds } : {}),
          ...(opts.metricFields ?? {}),
          ...(opts.reportFields ?? {}),
          ...(opts.notesFields ?? {}),
        }),
      });
      if (res.status === 401) {
        window.location.assign(loginUrlWithNext(`${window.location.pathname}${window.location.search}`));
        return { ok: false, failure: { status: 401, kind: "retry", message: "Tu sesión terminó. Inicia sesión de nuevo." } };
      }
      if (!res.ok) {
        return { ok: false, failure: await agentFailureFromResponse(res, { confirming: !!opts.proposalId || !!opts.confirmWrite, audience: creditAudience(auth?.role, auth?.is_owner) }) };
      }
      const response = (await res.json()) as PlatformAgentResponse;
      // Solo un mensaje de la persona (no una confirmación); nunca viaja el texto.
      if (question.trim() && !opts.confirmWrite && !opts.proposalId) track("assistant_message_sent");
      return { ok: true, response };
    } catch {
      return { ok: false, failure: networkFailure() };
    } finally {
      setAsking(false);
    }
  };

  return { ask, asking };
}
