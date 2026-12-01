import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ds";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { LIST_SHEETS_URL, parseSheetsError, type GoogleAccount, type SheetSummary } from "@/lib/sheetsIntegration";
import { relativeTime } from "@/lib/sources";
import { BrandName } from "@/components/brand/BrandName";

export type PickedSheet = { accountId: string; spreadsheetId: string; name: string };

const SELECT =
  "min-h-btn-lg w-full rounded-btn border border-border-control bg-bg px-3 text-base focus-visible:outline-none focus-visible:shadow-focus";

class ListSheetsError extends Error {
  reconnect: boolean;
  constructor(message: string, reconnect: boolean) {
    super(message);
    this.reconnect = reconnect;
  }
}

// Elegir de qué cuenta de Google y qué planilla se carga. Sin cuenta conectada, el primer paso es conectarla.
export function GooglePickerDialog({
  open,
  companyId,
  accounts,
  sourceEnabled,
  connecting,
  initialQuery,
  loadedIds,
  onOpenChange,
  onConnect,
  onPick,
}: {
  open: boolean;
  companyId: string;
  accounts: GoogleAccount[];
  sourceEnabled: boolean;
  connecting: boolean;
  initialQuery?: string;
  // Planillas que ya se cargaron: se marcan para no creer que se crea otra.
  loadedIds?: ReadonlySet<string>;
  onOpenChange: (open: boolean) => void;
  onConnect: () => void;
  onPick: (p: PickedSheet) => void;
}) {
  const usable = useMemo(() => accounts.filter((a) => !a.reconnect_required), [accounts]);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery ?? "");
    setAccountId((prev) => (prev && usable.some((a) => a.account_id === prev) ? prev : (usable[0]?.account_id ?? null)));
  }, [open, usable, initialQuery]);

  const sheetsQ = useQuery({
    queryKey: ["sources", companyId, "sheets", accountId],
    enabled: open && !!accountId,
    staleTime: 60_000,
    queryFn: async (): Promise<SheetSummary[]> => {
      const qs = `?company_id=${encodeURIComponent(companyId)}&account_id=${encodeURIComponent(accountId!)}&order_by=modified_time`;
      const res = await fetch(`${LIST_SHEETS_URL}${qs}`, { credentials: "include" });
      if (!res.ok) {
        const err = await parseSheetsError(res);
        throw new ListSheetsError(err.message ?? "No pudimos listar tus planillas. Prueba de nuevo.", err.reconnectRequired);
      }
      const data = await res.json();
      return Array.isArray(data?.sheets) ? data.sheets : [];
    },
  });

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all = sheetsQ.data ?? [];
    return needle ? all.filter((s) => s.name.toLowerCase().includes(needle)) : all;
  }, [sheetsQ.data, query]);

  const reconnectNeeded = accounts.filter((a) => a.reconnect_required);
  const failure = sheetsQ.error instanceof ListSheetsError ? sheetsQ.error : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dialog overflow-y-auto sm:max-w-surface-xl">
        <DialogHeader>
          <DialogTitle>Elige la planilla de Google</DialogTitle>
          <DialogDescription>La leemos tal cual está y te mostramos qué encontramos antes de guardar nada.</DialogDescription>
        </DialogHeader>

        {!sourceEnabled ? (
          <p role="status" className="rounded-card bg-surface-sidebar p-4 text-base">
            Google Sheets está desactivado para tu startup. Un administrador de <BrandName /> tiene que activarlo. Puedes cargar tus datos subiendo un Excel o CSV.
          </p>
        ) : accounts.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="Conecta tu cuenta de Google"
            description="Aquí verás tus planillas para elegir una. Para leerlas necesitamos que autorices el acceso de solo lectura."
            action={{ label: connecting ? "Conectando…" : "Conectar cuenta de Google", onClick: onConnect }}
            bordered={false}
          />
        ) : usable.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="Reconecta tu cuenta de Google"
            description="Aquí verás tus planillas para elegir una. Perdimos el acceso a tu cuenta: reconéctala y sigues desde aquí."
            action={{ label: connecting ? "Conectando…" : "Reconectar cuenta", onClick: onConnect }}
            bordered={false}
          />
        ) : (
          <div className="space-y-3">
            {usable.length > 1 && (
              <div className="space-y-2">
                <label htmlFor="gp-account" className="text-xs font-medium">Cuenta de Google</label>
                <select id="gp-account" value={accountId ?? ""} onChange={(e) => setAccountId(e.target.value)} className={SELECT}>
                  {usable.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.google_account_email}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {reconnectNeeded.length > 0 && (
              <p className="text-base text-text-secondary">
                Hay {reconnectNeeded.length === 1 ? "una cuenta" : `${reconnectNeeded.length} cuentas`} que pide{reconnectNeeded.length === 1 ? "" : "n"} reconectar.{" "}
                <Button type="button" variant="ghost" onClick={onConnect}>Reconectar</Button>
              </p>
            )}
            <div className="space-y-2">
              <label htmlFor="gp-search" className="text-xs font-medium">Buscar planilla</label>
              <input
                id="gp-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nombre de la planilla"
                className="control-h w-full rounded-btn border border-border-control bg-bg px-3 text-base focus-visible:outline-none focus-visible:shadow-focus"
              />
            </div>
            {sheetsQ.isLoading ? (
              <LoadingState variant="inline" label="Buscando tus planillas…" />
            ) : failure ? (
              <div role="alert" className="space-y-2 rounded-btn border border-danger-border bg-danger-subtle p-3 text-base text-danger">
                <p>{failure.message}</p>
                <Button type="button" variant="secondary" onClick={failure.reconnect ? onConnect : () => sheetsQ.refetch()}>
                  {failure.reconnect ? "Reconectar cuenta" : "Probar de nuevo"}
                </Button>
              </div>
            ) : sheetsQ.isError ? (
              <div role="alert" className="space-y-2 rounded-btn border border-danger-border bg-danger-subtle p-3 text-base text-danger">
                <p>No pudimos listar tus planillas. Revisa tu conexión y prueba de nuevo.</p>
                <Button type="button" variant="secondary" onClick={() => sheetsQ.refetch()}>Probar de nuevo</Button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center text-base text-text-secondary">
                <p>
                  {query
                    ? "Ninguna planilla coincide con la búsqueda. Prueba con otro nombre."
                    : "Aquí verás las planillas de esta cuenta para elegir una. Todavía no encontramos ninguna."}
                </p>
                <Button type="button" variant="secondary" onClick={() => (query ? setQuery("") : void sheetsQ.refetch())}>
                  {query ? "Limpiar búsqueda" : "Actualizar lista"}
                </Button>
              </div>
            ) : (
              <ul className="max-h-list divide-y divide-border overflow-y-auto rounded-card border border-border" aria-label="Planillas de Google">
                {filtered.map((s) => (
                  <li key={s.spreadsheet_id}>
                    <button
                      type="button"
                      onClick={() => onPick({ accountId: accountId!, spreadsheetId: s.spreadsheet_id, name: s.name })}
                      className="flex min-h-btn-md hit-target w-full flex-col items-start gap-1 px-4 py-3 text-left hover:bg-surface-sidebar"
                    >
                      <span className="break-words text-base font-medium">{s.name}</span>
                      <span className="text-xs text-text-secondary">
                        {loadedIds?.has(s.spreadsheet_id) ? "Ya la has cargado. Elígela para volver a analizarla." : s.modified_time ? `Modificada ${relativeTime(s.modified_time)}` : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
