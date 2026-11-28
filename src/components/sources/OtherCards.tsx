import { useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { fieldCountLabel, type SheetConnection } from "@/lib/sheetsIntegration";
import { excelLine, relativeTime, type ExcelLoad } from "@/lib/sources";
import { computeSourceStatus, type SourceStatus } from "@/lib/dataFreshness";
import { KindLine, SourceCard, StatusPill } from "@/components/sources/SourceBits";

// Listados guardados de una planilla: acciones sobre sus filas (resolver entidades, ver duplicados).
export function ListingMenu({
  connections,
  onResolve,
  onDuplicates,
  onOriginal,
}: {
  connections: SheetConnection[];
  onResolve: (c: SheetConnection) => void;
  onDuplicates: (c: SheetConnection) => void;
  // Solo para Excel: abre el archivo original que se subió.
  onOriginal?: (c: SheetConnection) => void;
}) {
  if (connections.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" className="min-h-11 min-w-11 px-2" aria-label="Más acciones sobre los listados">
          <MoreHorizontal size={16} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {connections.map((c, i) => (
          <div key={c.connection_id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              {c.sheet_name}
              {c.region_range ? ` · ${c.region_range}` : ""}
            </DropdownMenuLabel>
            <DropdownMenuItem className="min-h-11" onSelect={() => onResolve(c)}>Resolver entidades</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => onDuplicates(c)}>Ver duplicados</DropdownMenuItem>
            {onOriginal && <DropdownMenuItem className="min-h-11" onSelect={() => onOriginal(c)}>Ver archivo original</DropdownMenuItem>}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ExcelCard({
  load,
  canAct,
  highlighted,
  extraActions,
  onUpload,
  onHistory,
  onRemove,
}: {
  load: ExcelLoad;
  canAct: boolean;
  highlighted?: boolean;
  extraActions?: ReactNode;
  onUpload: () => void;
  onHistory: () => void;
  onRemove?: () => void;
}) {
  return (
    <SourceCard
      id={`excel-${load.key}`}
      title={load.fileName}
      badges={<KindLine>Subida una vez</KindLine>}
      highlighted={highlighted}
      actions={
        <>
          {canAct && <Button type="button" variant="outline" onClick={onUpload} className="min-h-11" aria-label={`Subir nueva versión: ${load.fileName}`}>Subir nueva versión</Button>}
          <Button type="button" variant="ghost" onClick={onHistory} className="min-h-11" aria-label={`Ver historial: ${load.fileName}`}>Ver historial</Button>
          {canAct && onRemove && <Button type="button" variant="ghost" onClick={onRemove} className="min-h-11" aria-label={`Eliminar: ${load.fileName}`}>Eliminar</Button>}
          {canAct && extraActions}
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{excelLine(load)}</p>
    </SourceCard>
  );
}

// Una conexión creada con la versión anterior de Fuentes. Se puede actualizar ahora o eliminar y volver a conectar.
// Cómo se dice el estado de una conexión anterior, en lenguaje llano.
const LEGACY_PILL: Record<SourceStatus, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  up_to_date: { label: "Al día", tone: "ok" },
  recent: { label: "Reciente", tone: "neutral" },
  stale: { label: "Desactualizada", tone: "warn" },
  critical: { label: "Hace mucho que no se actualiza", tone: "bad" },
  never_synced: { label: "Todavía no se leyó", tone: "bad" },
  sync_error: { label: "No pudimos actualizarla", tone: "bad" },
  reconnect_required: { label: "Reconecta tu cuenta de Google", tone: "bad" },
};

export function LegacyConnectionCard({
  connection: c,
  accountReconnect,
  busy,
  highlighted,
  extraActions,
  onSync,
  onReconnect,
}: {
  connection: SheetConnection;
  accountReconnect?: boolean;
  busy: boolean;
  highlighted?: boolean;
  extraActions?: ReactNode;
  onSync: () => void;
  onReconnect: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const isExcel = c.source === "excel";
  const label = `${c.spreadsheet_name} · ${c.sheet_name}`;
  const status = computeSourceStatus(c, accountReconnect ? { reconnect_required: true } : undefined);
  const pill = LEGACY_PILL[status];
  const failed = pill.tone === "bad";
  return (
    <>
      <SourceCard
        id={`conn-${c.connection_id}`}
        title={label}
        badges={
          <KindLine>{isExcel || c.sync_mode === "manual" || c.sync_mode === "snapshot" ? "Subida una vez" : "Se actualiza sola"}</KindLine>
        }
        pill={isExcel || status === "up_to_date" ? undefined : <StatusPill tone={pill.tone}>{pill.label}</StatusPill>}
        attention={!isExcel && failed ? "bad" : undefined}
        highlighted={highlighted}
        actions={
          <>
            {!isExcel && (
              <Button type="button" variant="outline" onClick={onSync} disabled={busy} className="min-h-11" aria-label={`${busy ? "Actualizando" : "Actualizar ahora"}: ${label}`}>
                {busy ? "Actualizando…" : "Actualizar ahora"}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={() => setConfirm(true)} className="min-h-11" aria-label={`Eliminar y volver a conectar: ${label}`}>Eliminar y volver a conectar</Button>
            {extraActions}
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          {isExcel ? `Subida ${relativeTime(c.last_synced_at ?? c.created_at)}` : `Última lectura ${relativeTime(c.last_synced_at)}`} · {fieldCountLabel(c.field_mappings)}.
        </p>
      </SourceCard>
      <ConfirmationDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Eliminar hoja conectada"
        description={`Se elimina «${label}» y los datos de filas que trajo de esa planilla. Las métricas que usan esos campos quedan sin dato hasta que vuelvas a cargarla. Los valores mensuales que ya están en Métricas no cambian. Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar y volver a conectar"
        variant="destructive"
        onConfirm={() => {
          setConfirm(false);
          onReconnect();
        }}
      />
    </>
  );
}
