import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, AlertTriangle, AlertCircle, Info, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import type { MetricDef, RawField } from "@/lib/metrics";
import type { MetricClassWarning, ImportLogEntry } from "@/lib/financialData";
import type { SheetConnection, GoogleAccount } from "@/lib/sheetsIntegration";
import { collectDataHealthIssues, type HealthIssueSeverity } from "@/lib/dataHealthIssues";
import { LIST_DATA_HEALTH_ISSUES_URL, type DataHealthIssue } from "@/lib/metricIntelligence";
import { cn } from "@/lib/utils";

type Props = {
  companyId: string | null;
  metrics: MetricDef[];
  warnings: MetricClassWarning[];
  rawFields: RawField[];
  connections: SheetConnection[];
  accounts: GoogleAccount[];
  importLogs: ImportLogEntry[];
  loading: boolean;
};

const SEVERITY_ICON: Record<HealthIssueSeverity, typeof AlertCircle> = {
  critical: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};
// Chip con fondo tenue + color base (piso de contraste 3:1 de "ícono sobre
// fondo tinte", no el 4.5:1 de texto — ver CLAUDE.md) para el ícono de cada
// fila; el resumen de arriba en cambio es texto chico sobre blanco, ahí sí
// hace falta la variante -dark (6.11:1/4.81:1, el token base no pasa AA).
const SEVERITY_CHIP: Record<HealthIssueSeverity, string> = {
  critical: "bg-danger-subtle text-danger",
  warning: "bg-warning-subtle text-text",
  info: "bg-surface-sidebar text-text-secondary",
};

// Salud de datos — combina señales 100% determinísticas ya calculables en
// el cliente (reconnect/sync errors/frescura/huérfanas/conflictos/campos sin
// usar, ver dataHealthIssues.ts) con list-data-health-issues real de backend
// (mapeos de baja confianza + anomalías estadísticas, con confidence
// verdadera). Ninguna de las dos mitades inventa nada — la diferencia es
// solo qué mitad puede calcularse sin IA.
export function MetricsDataHealthTab({ companyId, metrics, warnings, rawFields, connections, accounts, importLogs, loading }: Props) {
  const [backendIssues, setBackendIssues] = useState<DataHealthIssue[]>([]);
  const [loadingBackend, setLoadingBackend] = useState(true);
  useEffect(() => {
    if (!companyId) return;
    setLoadingBackend(true);
    fetch(`${LIST_DATA_HEALTH_ISSUES_URL}?company_id=${encodeURIComponent(companyId)}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : { issues: [] }))
      .then((data) => setBackendIssues(Array.isArray(data?.issues) ? data.issues : []))
      .catch(() => setBackendIssues([]))
      .finally(() => setLoadingBackend(false));
  }, [companyId]);

  if (loading) return <LoadingState variant="centered" className="py-12" />;

  const issues = collectDataHealthIssues({ accounts, connections, metrics, importLogs, rawFields, warnings, backendIssues });

  return (
    <div className="space-y-6">
      {/* Un solo número: cuántas cosas hay para revisar. La severidad se ve en el ícono de cada fila (D49). */}
      <div className="flex items-center gap-4 text-base">
        <span className={cn("font-medium", issues.length > 0 ? "text-text" : "text-text-secondary")}>
          {issues.length === 0 ? "Nada para revisar" : `${issues.length} ${issues.length === 1 ? "cosa" : "cosas"} para revisar`}
        </span>
        {loadingBackend && <span className="text-xs text-text-secondary ml-auto">Cargando señales adicionales…</span>}
      </div>

      {issues.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="Todo en orden." description="Aquí verás los problemas de datos que puedan afectar tus métricas. Hoy no detectamos ninguno." />
      ) : (
        <div className="space-y-2">
          {issues.map((issue) => {
            const Icon = SEVERITY_ICON[issue.severity];
            const content = (
              <>
                <span className={cn("flex items-center justify-center w-8 h-8 rounded-btn shrink-0", SEVERITY_CHIP[issue.severity])}>
                  <Icon size={14} strokeWidth={1.5} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-medium">{issue.title}</p>
                  <p className="text-xs text-text-secondary mt-1">{issue.description}</p>
                </div>
                {issue.targetPath && (
                  <ChevronRight size={15} strokeWidth={1.5} className="shrink-0 mt-2 text-text-secondary" aria-hidden="true" />
                )}
              </>
            );
            // Link a donde se resuelve el issue puntual (reconectar cuenta,
            // revisar la conexión, editar la métrica sin fuente, etc.) — antes
            // esta fila era puro texto informativo sin ninguna forma de llegar
            // desde acá a arreglarlo. Ver targetPath en dataHealthIssues.ts.
            return issue.targetPath ? (
              <Link
                key={issue.id}
                to={issue.targetPath}
                className="border border-border rounded-btn p-3 flex items-start gap-3 hover:border-border-strong hover:bg-surface-sidebar transition-colors"
              >
                {content}
              </Link>
            ) : (
              <div key={issue.id} className="border border-border rounded-btn p-3 flex items-start gap-3">
                {content}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
