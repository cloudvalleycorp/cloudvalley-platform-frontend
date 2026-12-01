import { useNavigate } from "react-router-dom";
import { FileSpreadsheet, AlertTriangle, ArrowRight, Info } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { LoadingState } from "@/components/LoadingState";
import { PremiumLockedNotice } from "@/components/PremiumLockedNotice";
import { usePremiumStatus } from "@/lib/features";
import { Button } from "@/components/ds";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { SheetConnection, GoogleAccount } from "@/lib/sheetsIntegration";
import { useSources } from "@/hooks/useSources";
import { QUIET_STATES, STATE_PILL, excelLine, googleKindLine, excelLoads, isLegacyConnection, lastResultLine, targetState } from "@/lib/sources";
import { StatusPill } from "@/components/sources/SourceBits";
import { fieldCountLabel } from "@/lib/sheetsIntegration";
import type { MetricDef, RawField } from "@/lib/metrics";
import { computeSourceStatus } from "@/lib/dataFreshness";
import { SourceStatusPill } from "@/components/metrics/SourceStatusPill";
import { resolveMetricSources } from "@/lib/metricLineage";

type Props = {
  companyId: string | null;
  isOwner: boolean;
  connections: SheetConnection[];
  accounts: GoogleAccount[];
  metrics: MetricDef[];
  rawFields: RawField[];
  loading: boolean;
};

// Fuentes de datos — antes invisible (GrowthTrackerSheets.tsx sin entrada de
// nav). Datos 100% reales: source_role/sync_mode/last_synced_at ya vienen
// del backend (list-sheet-connections, contrato 2026-08-30); Freshness es
// el único cálculo client-side, un heurístico honesto sobre un timestamp
// real (ver dataFreshness.ts), no un dato inventado.
export function MetricsDataSourcesTab({ companyId, isOwner, connections: allConnections, accounts, metrics, rawFields, loading }: Props) {
  const navigate = useNavigate();
  const needsReconnect = accounts.filter((a) => a.reconnect_required);
  // Las planillas cargadas con el flujo de planillas (Google y Excel) y las conexiones anteriores salen del mismo origen que Fuentes.
  const sources = useSources(companyId, isOwner);
  const premium = usePremiumStatus(companyId, isOwner);
  const reconnectIds = new Set(needsReconnect.map((a) => a.account_id));
  const sheets = sources.targets.map((t) => ({ t, state: targetState(t, reconnectIds, null, { noUsableAccount: accounts.length === 0 }) }));
  const excel = excelLoads(sources.imports);
  const connections = allConnections.filter(isLegacyConnection);

  if (loading || sources.loading) return <LoadingState variant="centered" className="py-12" />;
  // Una carga que falló no es una lista vacía.
  if (sources.ownerDataFailed || sources.importsFailed) return <LoadError what="tus planillas" onRetry={() => void sources.refresh()} />;
  const total = sources.targets.length + excelLoads(sources.imports).length + allConnections.filter(isLegacyConnection).length;

  const columns: DataTableColumn<SheetConnection>[] = [
    {
      header: "Fuente",
      cell: (c) => (
        <div className="min-w-0">
          <p className="font-medium truncate flex items-center gap-2">
            <FileSpreadsheet size={13} strokeWidth={1.5} className="text-text-secondary shrink-0" />
            {c.spreadsheet_name} · {c.sheet_name}
          </p>
          {c.field_mappings === null ? (
            // structure "grid"/"eav" (contrato 2026-08-31) nunca trae
            // field_mappings — el detalle de qué campo es cada concepto vive
            // en el mapeo avanzado, solo visible entrando a "Editar".
            <p className="text-xs text-text-secondary mt-1">{fieldCountLabel(c.field_mappings)}</p>
          ) : (
            <Popover>
              {/* Antes esto era solo un número ("4 campos") sin forma de ver
                  CUÁLES — el founder tenía que entrar a "Editar" (el wizard
                  completo) solo para chequear un mapeo. Encontrado en vivo
                  2026-09-03. field_mappings ya viene en list-sheet-connections,
                  no hace falta ningún request nuevo para mostrarlo aquí. */}
              <PopoverTrigger asChild>
                <button
                  type="button"
                  onClick={(e) => e.stopPropagation()}
                  className="text-xs text-text-secondary mt-1 hover:text-text hover:underline underline-offset-2"
                >
                  {fieldCountLabel(c.field_mappings)}
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-surface-sm" onClick={(e) => e.stopPropagation()}>
                <p className="text-xs font-medium mb-2">Campos mapeados</p>
                {c.field_mappings.length === 0 ? (
                  <p className="text-xs text-text-secondary">Aquí verás qué columna alimenta cada dato. Todavía no hay ninguna asignada.</p>
                ) : (
                  <ul className="space-y-2 max-h-list overflow-y-auto">
                    {c.field_mappings.map((f) => (
                      <li key={f.field_key} className="text-xs">
                        <span className="font-medium">{f.column}</span>
                        <span className="text-text-secondary"> → {f.field_key}</span>
                        {f.description && <p className="text-text-secondary mt-1">{f.description}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </PopoverContent>
            </Popover>
          )}
        </div>
      ),
    },
    {
      header: "Cómo se actualiza",
      cell: (c) => (
        <span className="text-xs text-text-secondary">
          {c.source === "excel" || c.sync_mode === "manual" || c.sync_mode === "snapshot" ? "Subida una vez" : "Se actualiza sola"}
        </span>
      ),
    },
    {
      header: "Última lectura",
      cell: (c) => <span className="text-xs text-text-secondary">{c.last_synced_at ? new Date(c.last_synced_at).toLocaleString("es-AR") : "Nunca"}</span>,
    },
    {
      header: "Estado",
      cell: (c) => {
        const account = accounts.find((a) => a.account_id === c.account_id);
        const status = computeSourceStatus(c, account);
        // Al día es el estado normal: solo se marca lo que pide atención (D49).
        return status === "up_to_date" ? null : <SourceStatusPill status={status} />;
      },
    },
    {
      header: "Métricas que la usan",
      cell: (c) => {
        const count = metrics.filter((m) => resolveMetricSources(m, metrics, rawFields).some((s) => s.connectionId === c.connection_id)).length;
        return <span className="text-xs text-text-secondary">{count}</span>;
      },
    },
  ];

  return (
    <div className="space-y-6">
      {needsReconnect.length > 0 && (
        <div className="border border-danger-border bg-danger-subtle rounded-btn p-3 flex items-start gap-3" aria-live="polite">
          <AlertTriangle size={15} strokeWidth={1.5} className="text-danger shrink-0 mt-1" />
          <div className="text-base">
            <p className="font-medium">
              {needsReconnect.length} cuenta{needsReconnect.length === 1 ? "" : "s"} de Google perdió el acceso
            </p>
            <p className="text-xs text-text-secondary mt-1">{needsReconnect.map((a) => a.google_account_email).join(", ")}</p>
          </div>
          <Button size="sm" variant="secondary" className="ml-auto shrink-0" onClick={() => navigate("/growth-tracker/sheets")}>
            Reconectar
          </Button>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 empty:hidden">
        {total > 0 && <p className="text-base text-text-secondary">
          {sheets.length + excel.length + connections.length} planilla{sheets.length + excel.length + connections.length === 1 ? "" : "s"} cargada{sheets.length + excel.length + connections.length === 1 ? "" : "s"}
        </p>}
        {total > 0 && !premium.locked && (
          <Button variant="primary" size="sm" onClick={() => navigate("/growth-tracker/sheets")}>
            Gestionar fuentes <ArrowRight size={13} />
          </Button>
        )}
      </div>

      {premium.locked && (
        <div className="space-y-3">
          <PremiumLockedNotice />
          {total === 0 && isOwner && (
            <Button variant="primary" onClick={() => navigate("/metrics?tab=explorer")}>
              Cargar mis números
            </Button>
          )}
        </div>
      )}

      {sheets.length + excel.length + connections.length === 0 ? (
        premium.locked && isOwner ? null : <EmptyState
          icon={FileSpreadsheet}
          title="Aquí verás tus planillas"
          description={
            !isOwner
              ? "Muestran de dónde salen tus números. Solo el dueño de la startup puede agregarlas."
                : "Con ellas armamos tus métricas a partir de tus datos. Todavía no has cargado ninguna."
          }
          action={
            !isOwner
              ? undefined
                : { label: "Cargar una planilla", onClick: () => navigate("/growth-tracker/sheets") }
          }
        />
      ) : (
        <>
          {(sheets.length > 0 || excel.length > 0) && (
            <section aria-labelledby="src-sheets" className="space-y-2">
              <h2 id="src-sheets" className="text-base font-medium text-text-secondary">Planillas</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-card">
                {sheets.map(({ t, state }) => (
                  <li key={t.target_id}>
                    <button
                      type="button"
                      onClick={() => navigate("/growth-tracker/sheets")}
                      className="flex min-h-btn-md hit-target w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-sidebar"
                    >
                      <span className="min-w-0 space-y-1">
                        <span className="flex items-center gap-2 text-base font-medium">
                          <FileSpreadsheet size={13} strokeWidth={1.5} className="shrink-0 text-text-secondary" aria-hidden="true" />
                          <span className="break-words">{t.file_name ?? "Planilla de Google"}</span>
                        </span>
                        <span className="block text-xs text-text-secondary">
                          {googleKindLine(t)}. {lastResultLine(t)}
                        </span>
                      </span>
                      {!QUIET_STATES.includes(state) && <StatusPill tone={STATE_PILL[state].tone}>{STATE_PILL[state].label}</StatusPill>}
                    </button>
                  </li>
                ))}
                {excel.map((l) => (
                  <li key={l.key}>
                    <button
                      type="button"
                      onClick={() => navigate("/growth-tracker/sheets")}
                      className="flex min-h-btn-md hit-target w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-sidebar"
                    >
                      <span className="min-w-0 space-y-1">
                        <span className="flex items-center gap-2 text-base font-medium">
                          <FileSpreadsheet size={13} strokeWidth={1.5} className="shrink-0 text-text-secondary" aria-hidden="true" />
                          <span className="break-words">{l.fileName}</span>
                        </span>
                        <span className="block text-xs text-text-secondary">Subida una vez. {excelLine(l)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {connections.length > 0 && (
            <section aria-labelledby="src-legacy" className="space-y-2">
              <h2 id="src-legacy" className="text-base font-medium text-text-secondary">Conexiones anteriores</h2>
              <DataTable
                columns={columns}
                rows={connections}
                rowKey={(c) => c.connection_id}
                emptyLabel="Sin conexiones anteriores."
                onRowClick={(c) => navigate(`/growth-tracker/sheets?connection_id=${encodeURIComponent(c.connection_id)}`)}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
