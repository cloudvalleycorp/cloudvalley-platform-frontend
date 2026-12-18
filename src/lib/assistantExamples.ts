import type { PlatformAgentSurface } from "@/lib/aiInsights";

/**
 * Preguntas de ejemplo por superficie. Cada una es algo que ese rol puede pedir y que el Asistente resuelve con datos que existen
 * (nada de planes o proyecciones que la plataforma no guarda, ni escrituras que el rol no tenga). Se rellenan en el campo: no se envían solas.
 */
export function surfaceExamples(surface: PlatformAgentSurface, companyIds?: string[]): string[] {
  switch (surface) {
    case "metrics":
      return ["¿Por qué subió el burn este mes?", "Prepara el Reporte del mes", "¿Cómo evolucionó mi runway en los últimos meses?"];
    case "investor_portfolio":
    case "investor_overview":
      return companyIds && companyIds.length > 0
        ? ["Compara el Revenue de estas startups", "¿Cuál viene quemando más caja este trimestre?"]
        : ["¿Cómo viene mi portfolio este trimestre?", "¿Qué startup necesita más atención ahora?"];
    case "investor_reporting":
      return ["¿Quién no reportó este mes?", "Resume el estado de reporte de mi portfolio"];
    case "investor_data_room":
      return ["¿Qué documentos subieron mis startups este mes?", "¿A quién le falta el cap table?"];
    case "investor_tasks":
      return ["¿Qué tengo vencido?", "Resúmeme mis tareas de esta semana"];
    case "founder_dashboard":
      return ["¿Por qué bajó el runway este mes?", "¿Qué debería priorizar esta semana?"];
    case "founder_roadmap":
      return ["¿Qué me falta para estar listo para levantar?", "¿Qué tareas críticas tengo pendientes?"];
    case "founder_data_room":
      return ["¿Qué documentos me faltan subir?", "¿Cuál es el estado de mi cap table?"];
    case "report_editor":
      return ["¿Qué métricas me faltan para un Reporte completo?"];
    case "admin_dashboard":
      return ["¿Cuántas startups activas hay?", "¿Qué pasó esta semana en la plataforma?"];
    default:
      return ["¿Por qué bajó el churn el mes pasado?", "Crea una métrica de churn mensual sobre clientes activos", "Arma el Reporte del mes"];
  }
}
