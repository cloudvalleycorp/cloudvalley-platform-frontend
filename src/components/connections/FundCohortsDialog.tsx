import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Tags } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { EmptyState } from "@/components/EmptyState";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { SkeletonSection } from "@/components/SkeletonSection";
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

// Administración de la lista de cohortes del fondo (crear, renombrar, archivar, eliminar solo sin uso; hasta 50, nombres únicos).
// Solo el dueño escribe; el miembro ve la lista. La autorización real es del servidor. El nombre es texto de un tercero: siempre texto de React.

export function FundCohortsDialog({ open, onOpenChange, isOwner }: { open: boolean; onOpenChange: (open: boolean) => void; isOwner: boolean }) {
  const qc = useQueryClient();
  const list = useFundCohortsQuery(open);
  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FundCohort | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const inflight = useRef(false); // guarda síncrona: el estado llega tarde y el doble clic enviaría dos veces

  const cohorts = list.data ?? [];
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
    if (await run("create", () => createFundCohort(newName), "Cohorte creada.", setCreateError)) setNewName("");
  };

  const rename = async () => {
    if (!editing) return;
    const local = cohortNameError(editing.name);
    if (local) return setEditError(local);
    setEditError(null);
    if (await run(editing.id, () => renameFundCohort(editing.id, editing.name), "Cohorte renombrada.", setEditError)) setEditing(null);
  };

  const remove = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    await run(target.id, () => deleteFundCohort(target.id), "Cohorte eliminada.");
    setDeleteTarget(null);
  };

  const atLimit = cohorts.length >= MAX_COHORTS;

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Cohortes del fondo"
        description="Agrupa tus startups con una lista propia. Solo tu fondo ve esta etiqueta. Si una cohorte está en uso, archívala en lugar de eliminarla."
        contentClassName="sm:max-w-lg"
        footer={<Button onClick={() => onOpenChange(false)}>Cerrar</Button>}
      >
        {isOwner ? (
          <div className="space-y-1">
            <FormField
              label="Cohorte nueva"
              htmlFor="cohort-new"
              helpText={`${cohorts.length} de ${MAX_COHORTS}. Hasta 40 caracteres. Cada nombre es único en tu fondo.`}
              error={createError ?? undefined}
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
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
                  className="h-11"
                />
                <Button type="button" onClick={() => void create()} disabled={atLimit || busyId === "create"}>
                  {busyId === "create" ? "Creando…" : "Crear cohorte"}
                </Button>
              </div>
            </FormField>
            {atLimit && <p className="text-xs text-muted-foreground">Llegaste al máximo de {MAX_COHORTS} cohortes. Archiva o elimina alguna para crear otra.</p>}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Solo el dueño del fondo crea, renombra, archiva y elimina cohortes.</p>
        )}

        {list.isLoading ? (
          <div aria-label="Cargando cohortes">
            <SkeletonSection rows={3} columns={2} />
          </div>
        ) : list.isError ? (
          <LoadError what="las cohortes" status={errorStatus(list.error)} onRetry={() => void list.refetch()} forbiddenHint="Solo el equipo del fondo puede verlas." bordered={false} className="p-4" />
        ) : cohorts.length === 0 ? (
          <EmptyState icon={Tags} title="Todavía no tienes cohortes." description={isOwner ? "Crea la primera arriba y asígnala a tus startups desde Conexiones." : undefined} bordered={false} className="p-6" />
        ) : (
          <ul className="space-y-2" aria-label="Cohortes del fondo">
            {cohorts.map((c) => (
              <li key={c.id} className="border border-border rounded-lg p-3 bg-card">
                {editing?.id === c.id ? (
                  <div className="space-y-2">
                    <FormField label={`Nuevo nombre de ${c.name}`} htmlFor={`cohort-edit-${c.id}`} error={editError ?? undefined}>
                      <Input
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
                        className="h-11"
                      />
                    </FormField>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => { setEditing(null); setEditError(null); }}>
                        Cancelar
                      </Button>
                      <Button size="sm" disabled={busyId === c.id} onClick={() => void rename()}>
                        {busyId === c.id ? "Guardando…" : "Guardar"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-medium truncate">{c.name}</span>
                      {c.archived && <Badge variant="outline">Archivada</Badge>}
                    </div>
                    {isOwner && (
                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                        <Button size="sm" variant="outline" disabled={!!busyId} aria-label={`Renombrar la cohorte ${c.name}`} onClick={() => { setEditError(null); setEditing({ id: c.id, name: c.name }); }}>
                          Renombrar
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!!busyId}
                          aria-label={`${c.archived ? "Restaurar" : "Archivar"} la cohorte ${c.name}`}
                          onClick={() => void run(c.id, () => setFundCohortArchived(c.id, !c.archived), c.archived ? "Cohorte restaurada." : "Cohorte archivada.")}
                        >
                          {c.archived ? "Restaurar" : "Archivar"}
                        </Button>
                        <Button size="sm" variant="ghost" disabled={!!busyId} aria-label={`Eliminar la cohorte ${c.name}`} onClick={() => setDeleteTarget(c)}>
                          Eliminar
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </FormDialog>

      <ConfirmationDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Eliminar cohorte"
        description={
          <>
            Vas a eliminar la cohorte <span className="text-foreground font-medium">{deleteTarget?.name}</span>. Solo se puede si ninguna conexión, invitación ni enlace la usa. Si está en
            uso, el servidor no la elimina y puedes archivarla.
          </>
        }
        confirmLabel="Eliminar cohorte"
        variant="destructive"
        busy={!!busyId}
        onConfirm={() => void remove()}
      />
    </>
  );
}
