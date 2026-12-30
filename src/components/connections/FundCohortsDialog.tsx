import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Tags } from "lucide-react";
import { Badge, Button, CardRow, CardRows, TextField } from "@/components/ds";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { EmptyState } from "@/components/EmptyState";
import { FormDialog } from "@/components/FormDialog";
import { LoadError } from "@/components/LoadError";
import { SkeletonSection } from "@/components/SkeletonSection";
import { useConnectedConnectionsQuery } from "@/hooks/useCohortFilter";
import { errorStatus } from "@/lib/loadError";
import {
  FUND_COHORTS_KEY,
  MAX_COHORTS,
  cohortNameError,
  createFundCohort,
  deleteFundCohort,
  renameFundCohort,
  setFundCohortArchived,
  useFundCohortsQuery,
  type FundCohort,
  COHORT_NAME_MAX,
} from "@/lib/fundCohorts";

// Administración de la lista de batches del fondo (crear, renombrar, archivar, eliminar solo sin uso; hasta 50, nombres únicos).
// Solo el dueño escribe; el miembro ve la lista. La autorización real es del servidor. El nombre es texto de un tercero: siempre texto de React.

export function FundCohortsDialog({ open, onOpenChange, isOwner }: { open: boolean; onOpenChange: (open: boolean) => void; isOwner: boolean }) {
  const qc = useQueryClient();
  const list = useFundCohortsQuery(open);
  const connectionsQ = useConnectedConnectionsQuery(open);
  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FundCohort | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const inflight = useRef(false); // guarda síncrona: el estado llega tarde y el doble clic enviaría dos veces

  const cohorts = list.data ?? [];
  // Solo conexiones activas (no invitaciones ni enlaces). Si no cargaron, "Sin dato": nunca 0.
  const startupCount = (cohortId: string): string => {
    if (!connectionsQ.isSuccess) return "Sin dato";
    const n = connectionsQ.data.filter((c) => c.counterpart_type === "company" && c.fund_cohort?.id === cohortId).length;
    return `${n} ${n === 1 ? "startup conectada" : "startups conectadas"}`;
  };
  const refresh = () => qc.invalidateQueries({ queryKey: FUND_COHORTS_KEY });

  const run = async (key: string, task: () => Promise<{ ok: boolean; message: string }>, done: string, onError?: (m: string) => void): Promise<boolean> => {
    if (inflight.current) return false;
    inflight.current = true;
    setBusyId(key);
    try {
      const res = await task();
      if (!res.ok) {
        if (onError) onError(res.message);
        else toast.error(res.message);
        return false;
      }
      toast.success(done);
      await refresh();
      return true;
    } finally {
      inflight.current = false;
      setBusyId(null);
    }
  };

  const create = async () => {
    const local = cohortNameError(newName);
    if (local) return setCreateError(local);
    setCreateError(null);
    if (await run("create", () => createFundCohort(newName), "Batch creado.", setCreateError)) setNewName("");
  };

  const rename = async () => {
    if (!editing) return;
    const local = cohortNameError(editing.name);
    if (local) return setEditError(local);
    setEditError(null);
    if (await run(editing.id, () => renameFundCohort(editing.id, editing.name), "Batch renombrado.", setEditError)) setEditing(null);
  };

  const remove = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    // Si falla, el diálogo sigue abierto: el error se ve donde se pidió y se puede reintentar.
    if (await run(target.id, () => deleteFundCohort(target.id), "Batch eliminado.")) setDeleteTarget(null);
  };

  const atLimit = cohorts.length >= MAX_COHORTS;

  return (
    <>
      <FormDialog
        size="regular"
        open={open}
        onOpenChange={onOpenChange}
        title="Batches del fondo"
        description="Agrupa tus startups con una lista propia. Cada startup conectada ve el batch que le asignas y ningún otro fondo lo ve. El conteo de cada batch cuenta solo startups conectadas, no invitaciones ni enlaces. Si un batch está en uso, archívalo en lugar de eliminarlo."
        footer={<Button variant="secondary" onClick={() => onOpenChange(false)}>Cerrar</Button>}
      >
        {/* El margen interno evita que el anillo de foco se recorte en el cuerpo con scroll del diálogo. */}
        <div className="space-y-4 p-1">
        {isOwner ? (
          <div className="flex flex-col items-start gap-3">
            <TextField
              className="w-full"
              label="Batch nuevo"
              hint={`${cohorts.length} de ${MAX_COHORTS}. Formato libre, por ejemplo "2026-Q1" o "Spring 2026". Hasta 40 caracteres.`}
              error={createError ? <span role="alert">{createError}</span> : undefined}
              id="cohort-new"
              value={newName}
              maxLength={COHORT_NAME_MAX}
              disabled={atLimit}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void create();
                }
              }}
            />
            <Button variant="primary" onClick={() => void create()} disabled={atLimit || busyId === "create"}>
              {busyId === "create" ? "Creando…" : "Crear batch"}
            </Button>
            {atLimit && <p className="text-xs text-text-secondary">Llegaste al máximo de {MAX_COHORTS} batches. Archiva o elimina alguno para crear otro.</p>}
          </div>
        ) : (
          <p className="text-base text-text-secondary">Solo el dueño del fondo crea, renombra, archiva y elimina batches.</p>
        )}

        {list.isLoading ? (
          <div aria-label="Cargando batches">
            <SkeletonSection rows={3} columns={2} />
          </div>
        ) : list.isError ? (
          <LoadError what="los batches" status={errorStatus(list.error)} onRetry={() => void list.refetch()} forbiddenHint="Solo el equipo del fondo puede verlas." bordered={false} className="p-4" />
        ) : cohorts.length === 0 ? (
          <EmptyState icon={Tags} title="Todavía no tienes batches." description={isOwner ? "Los batches agrupan a tus startups, por ejemplo por año de ingreso. Crea el primero arriba y asígnalo desde cada conexión." : "El dueño del fondo todavía no creó batches. Cuando los cree, los verás en cada conexión."} bordered={false} className="p-6" />
        ) : (
          <CardRows aria-label="Batches del fondo">
            {cohorts.map((c) => (
              <CardRow key={c.id}>
                <div className="w-full min-w-0">
                {editing?.id === c.id ? (
                  <div className="space-y-3">
                    <TextField
                      label={`Nuevo nombre de ${c.name}`}
                      error={editError ? <span role="alert">{editError}</span> : undefined}
                      id={`cohort-edit-${c.id}`}
                      value={editing.name}
                      maxLength={COHORT_NAME_MAX}
                      onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void rename();
                        }
                      }}
                    />
                    <div className="flex justify-end gap-3">
                      <Button size="sm" variant="ghost" onClick={() => { setEditing(null); setEditError(null); }}>
                        Cancelar
                      </Button>
                      <Button size="sm" disabled={busyId === c.id} onClick={() => void rename()}>
                        {busyId === c.id ? "Guardando…" : "Guardar"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-medium truncate">{c.name}</span>
                      {c.archived && <Badge>Archivado</Badge>}
                    </div>
                    <div className="text-xs text-text-secondary">
                      {startupCount(c.id)}
                    </div>
                    {isOwner && (
                      <div className="flex flex-wrap items-center gap-3">
                        <Button size="sm" disabled={!!busyId} aria-label={`Renombrar el batch ${c.name}`} onClick={() => { setEditError(null); setEditing({ id: c.id, name: c.name }); }}>
                          Renombrar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!!busyId}
                          aria-label={`${c.archived ? "Restaurar" : "Archivar"} el batch ${c.name}`}
                          onClick={() => void run(c.id, () => setFundCohortArchived(c.id, !c.archived), c.archived ? "Batch restaurado." : "Batch archivado.")}
                        >
                          {c.archived ? "Restaurar" : "Archivar"}
                        </Button>
                        <Button size="sm" variant="danger" disabled={!!busyId} aria-label={`Eliminar el batch ${c.name}`} onClick={() => setDeleteTarget(c)}>
                          Eliminar
                        </Button>
                      </div>
                    )}
                  </div>
                )}
                </div>
              </CardRow>
            ))}
          </CardRows>
        )}
        </div>
      </FormDialog>

      <ConfirmationDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Eliminar batch"
        description={
          <>
            Vas a eliminar el batch <span className="text-text font-medium">{deleteTarget?.name}</span>. Solo se puede si ninguna conexión, invitación ni enlace lo usa. Si está en
            uso, el servidor no lo elimina y puedes archivarlo.
          </>
        }
        confirmLabel="Eliminar batch"
        variant="destructive"
        busy={!!busyId}
        onConfirm={() => void remove()}
      />
    </>
  );
}
