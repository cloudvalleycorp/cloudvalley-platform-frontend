import { useNavigate } from "react-router-dom";
import { FileSpreadsheet, AlertTriangle, ArrowRight, Info } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { PremiumLockedNotice } from "@/components/PremiumLockedNotice";
import { usePremiumStatus } from "@/lib/features";
import { Button } from "@/components/ui/button";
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

  if (loading || sources.loading) return <LoadingState variant="centered" className="py-16" />;

  const columns: DataTableColumn<SheetConnection>[] = [
    {
      header: "Fuente",
      cell: (c) => (
        <div className="min-w-0">
          <p className="font-medium truncate flex items-center gap-1.5">
            <FileSpreadsheet size={13} strokeWidth={1.5} className="text-muted-foreground shrink-0" />
            {c.spreadsheet_name} · {c.sheet_name}
          </p>
          {c.field_mappings === null ? (
            // structure "grid"/"eav" (contrato 2026-08-31) nunca trae
            // field_mappings — el detalle de qué campo es cada concepto vive
            // en el mapeo avanzado, solo visible entrando a "Editar".
            <p className="text-xs text-muted-foreground mt-0.5">{fieldCountLabel(c.field_mappings)}</p>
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
                  className="text-xs text-muted-foreground mt-0.5 hover:text-foreground hover:underline underline-offset-2"
                >
                  {fieldCountLabel(c.field_mappings)}
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80" onClick={(e) => e.stopPropagation()}>
                <p className="text-xs font-medium mb-2">Campos mapeados</p>
                {c.field_mappings.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Todavía no se mapeó ninguna columna.</p>
                ) : (
                  <ul className="space-y-1.5 max-h-64 overflow-y-auto">
                    {c.field_mappings.map((f) => (
                      <li key={f.field_key} className="text-xs">
                        <span className="font-medium">{f.column}</span>
                        <span className="text-muted-foreground"> → {f.field_key}</span>
                        {f.description && <p className="text-muted-foreground mt-0.5">{f.description}</p>}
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
        <span className="text-xs text-muted-foreground">
          {c.source === "excel" || c.sync_mode === "manual" || c.sync_mode === "snapshot" ? "Subida una vez" : "Se actualiza sola"}
        </span>
      ),
    },
    {
      header: "Última lectura",
      cell: (c) => <span className="text-xs text-muted-foreground">{c.last_synced_at ? new Date(c.last_synced_at).toLocaleString("es-AR") : "Nunca"}</span>,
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
        return <span className="text-xs text-muted-foreground">{count}</span>;
      },
    },
  ];

  return (
    <div className="space-y-6">
      {needsReconnect.length > 0 && (
        <div className="border border-destructive/40 bg-destructive/5 rounded-md p-3 flex items-start gap-2.5" aria-live="polite">
          <AlertTriangle size={15} strokeWidth={1.5} className="text-destructive shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-medium">
              {needsReconnect.length} cuenta{needsReconnect.length === 1 ? "" : "s"} de Google perdió el acceso
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">{needsReconnect.map((a) => a.google_account_email).join(", ")}</p>
          </div>
          <Button size="sm" variant="outline" className="ml-auto shrink-0" onClick={() => navigate("/growth-tracker/sheets")}>
            Reconectar
          </Button>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {sheets.length + excel.length + connections.length} planilla{sheets.length + excel.length + connections.length === 1 ? "" : "s"} cargada{sheets.length + excel.length + connections.length === 1 ? "" : "s"}
        </p>
        {!premium.locked && (
          <Button size="sm" className="min-h-11" onClick={() => navigate("/growth-tracker/sheets")}>
            Gestionar fuentes <ArrowRight size={13} className="ml-1.5" />
          </Button>
        )}
      </div>

      {premium.locked && <PremiumLockedNotice />}

      {sheets.length + excel.length + connections.length === 0 ? (
        premium.locked ? null : <EmptyState
          icon={FileSpreadsheet}
          title="Todavía no cargaste ninguna planilla."
          description="Conecta una hoja de Google o sube un Excel y armamos tus métricas a partir de tus datos."
          action={{ label: "Cargar una planilla", onClick: () => navigate("/growth-tracker/sheets") }}
        />
      ) : (
        <>
          {(sheets.length > 0 || excel.length > 0) && (
            <section aria-labelledby="src-sheets" className="space-y-2">
              <h2 id="src-sheets" className="text-[0.6875rem] font-semibold uppercase tracking-wide text-muted-foreground">Planillas</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                {sheets.map(({ t, state }) => (
                  <li key={t.target_id}>
                    <button
                      type="button"
                      onClick={() => navigate("/growth-tracker/sheets")}
                      className="flex min-h-11 w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface"
                    >
                      <span className="min-w-0 space-y-0.5">
                        <span className="flex items-center gap-2 text-sm font-medium">
                          <FileSpreadsheet size={13} strokeWidth={1.5} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span className="break-words">{t.file_name ?? "Planilla de Google"}</span>
                        </span>
                        <span className="block text-xs text-muted-foreground">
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
                      className="flex min-h-11 w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface"
                    >
                      <span className="min-w-0 space-y-0.5">
                        <span className="flex items-center gap-2 text-sm font-medium">
                          <FileSpreadsheet size={13} strokeWidth={1.5} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span className="break-words">{l.fileName}</span>
                        </span>
                        <span className="block text-xs text-muted-foreground">Subida una vez. {excelLine(l)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {connections.length > 0 && (
            <section aria-labelledby="src-legacy" className="space-y-2">
              <h2 id="src-legacy" className="text-[0.6875rem] font-semibold uppercase tracking-wide text-muted-foreground">Conexiones anteriores</h2>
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
