import { useEffect, useState } from "react";
import { toast } from "sonner";
import { X, Pencil, ArrowRightLeft } from "lucide-react";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ds";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { handleMembershipError } from "@/lib/membership";
import {
  LIST_ENTITY_ALIASES_URL,
  UPDATE_ENTITY_ALIAS_URL,
  DELETE_ENTITY_ALIAS_URL,
  type EntityType,
  type CanonicalEntity,
} from "@/lib/entityResolution";

const ENTITY_TYPE_LABELS: Record<EntityType, string> = { customer: "Cliente", vendor: "Proveedor", account: "Cuenta" };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string | null;
};

// Pantalla de post-confirmación de resolve-entities — corrige agrupaciones
// que la IA armó mal: renombrar un cluster, mover un alias suelto a otra
// entidad canónica, o sacarlo (soft-delete, queda auditable). Nada de esto
// reprocesa filas históricas — mismo límite ya documentado en
// EntityResolutionDialog.
export function EntityAliasesDialog({ open, onOpenChange, companyId }: Props) {
  const [entityType, setEntityType] = useState<EntityType>("customer");
  const [entities, setEntities] = useState<CanonicalEntity[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [movingAlias, setMovingAlias] = useState<{ alias: string; fromId: string } | null>(null);
  const [moveTargetId, setMoveTargetId] = useState("");
  const [confirmRemoveAlias, setConfirmRemoveAlias] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `${LIST_ENTITY_ALIASES_URL}?company_id=${encodeURIComponent(companyId)}&entity_type=${entityType}`,
        { credentials: "include" }
      );
      if (await handleMembershipError(res)) return;
      const data = await res.json();
      setEntities(Array.isArray(data?.entities) ? data.entities : []);
    } catch {
      toast.error("No se pudieron cargar las entidades");
      setEntities([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entityType, companyId]);

  const rename = async (canonicalEntityId: string, currentAliases: string[]) => {
    if (!companyId || currentAliases.length === 0 || !renameValue.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(UPDATE_ENTITY_ALIAS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: companyId,
          entity_type: entityType,
          alias: currentAliases[0],
          canonical_entity_id: canonicalEntityId,
          display_name: renameValue.trim(),
        }),
      });
      if (await handleMembershipError(res)) return;
      if (!res.ok) {
        toast.error("No se pudo renombrar");
        return;
      }
      toast.success("Renombrado");
      setRenaming(null);
      load();
    } catch {
      toast.error("No se pudo renombrar");
    } finally {
      setBusy(false);
    }
  };

  const move = async () => {
    if (!companyId || !movingAlias || !moveTargetId) return;
    setBusy(true);
    try {
      const res = await fetch(UPDATE_ENTITY_ALIAS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: companyId,
          entity_type: entityType,
          alias: movingAlias.alias,
          canonical_entity_id: moveTargetId,
        }),
      });
      if (await handleMembershipError(res)) return;
      if (!res.ok) {
        toast.error("No se pudo mover");
        return;
      }
      toast.success("Alias movido");
      setMovingAlias(null);
      setMoveTargetId("");
      load();
    } catch {
      toast.error("No se pudo mover");
    } finally {
      setBusy(false);
    }
  };

  const removeAlias = async (alias: string) => {
    if (!companyId) return;
    setBusy(true);
    try {
      const res = await fetch(DELETE_ENTITY_ALIAS_URL, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, entity_type: entityType, alias }),
      });
      if (await handleMembershipError(res)) return;
      if (!res.ok) {
        toast.error("No se pudo quitar el alias");
        return;
      }
      toast.success("Alias quitado");
      setConfirmRemoveAlias(null);
      load();
    } catch {
      toast.error("No se pudo quitar el alias");
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Clientes y proveedores agrupados"
      description="Revisa y corrige cómo se agruparon: renombra un grupo, pasa un nombre a otro grupo o sácalo."
      contentClassName="sm:max-w-surface-xl"
      footer={
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          Cerrar
        </Button>
      }
    >
      <FormField label="Tipo">
        <Select value={entityType} onValueChange={(v) => setEntityType(v as EntityType)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(ENTITY_TYPE_LABELS) as EntityType[]).map((t) => (
              <SelectItem key={t} value={t}>
                {ENTITY_TYPE_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>

      {loading ? (
        <LoadingState variant="inline" label="Cargando entidades…" />
      ) : !entities || entities.length === 0 ? (
        <EmptyState
          bordered={false}
          title="Aquí verás los nombres unificados"
          description="Sirven para que un mismo cliente o proveedor no se cuente dos veces. Aparecen al confirmar una propuesta en «Resolver entidades»."
        />
      ) : (
        <div className="space-y-3">
          {entities.map((e) => (
            <div key={e.canonical_entity_id} className="border border-border rounded-btn p-3">
              <div className="flex items-center justify-between gap-2 mb-2">
                {renaming === e.canonical_entity_id ? (
                  <div className="flex items-center gap-2 flex-1">
                    <Input
                      value={renameValue}
                      onChange={(ev) => setRenameValue(ev.target.value)}
                      className="control-h text-base"
                      aria-label="Nuevo nombre"
                      autoFocus
                    />
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => rename(e.canonical_entity_id, e.aliases)}>
                      Guardar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setRenaming(null)}>
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <>
                    <p className="font-medium text-base">{e.display_name}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setRenaming(e.canonical_entity_id);
                        setRenameValue(e.display_name);
                      }}
                      className="text-text-secondary hover:text-text shrink-0"
                      aria-label={`Renombrar ${e.display_name}`}
                    >
                      <Pencil size={12} strokeWidth={1.5} />
                    </button>
                  </>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {e.aliases.map((alias) => (
                  <span key={alias} className="inline-flex items-center gap-1 text-xs bg-surface-sidebar border border-border rounded-btn px-2 py-1">
                    {alias}
                    <button
                      type="button"
                      onClick={() => {
                        setMovingAlias({ alias, fromId: e.canonical_entity_id });
                        setMoveTargetId("");
                      }}
                      aria-label={`Mover ${alias} a otra entidad`}
                      title="Mover a otra entidad"
                    >
                      <ArrowRightLeft size={10} strokeWidth={1.5} />
                    </button>
                    <button type="button" onClick={() => setConfirmRemoveAlias(alias)} aria-label={`Quitar ${alias}`} title="Quitar">
                      <X size={10} strokeWidth={1.5} />
                    </button>
                  </span>
                ))}
              </div>
              {movingAlias?.fromId === e.canonical_entity_id && (
                <div className="flex items-center gap-2 mt-2 pt-2 border-t border-border">
                  <span className="text-xs text-text-secondary shrink-0">Mover "{movingAlias.alias}" a:</span>
                  <Select value={moveTargetId} onValueChange={setMoveTargetId}>
                    <SelectTrigger className="control-h text-base flex-1">
                      <SelectValue placeholder="Elige la entidad destino…" />
                    </SelectTrigger>
                    <SelectContent>
                      {entities
                        .filter((t) => t.canonical_entity_id !== e.canonical_entity_id)
                        .map((t) => (
                          <SelectItem key={t.canonical_entity_id} value={t.canonical_entity_id}>
                            {t.display_name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <Button variant="secondary" size="sm" disabled={busy || !moveTargetId} onClick={move}>
                    Mover
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setMovingAlias(null)}>
                    Cancelar
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <ConfirmationDialog
        open={!!confirmRemoveAlias}
        onOpenChange={(o) => !o && setConfirmRemoveAlias(null)}
        title="¿Quitar este alias?"
        description={`"${confirmRemoveAlias}" deja de agruparse con esta entidad. Las filas históricas que ya se sincronizaron no cambian, solo afecta a las que lleguen de ahora en más.`}
        confirmLabel="Quitar"
        variant="destructive"
        onConfirm={() => confirmRemoveAlias && removeAlias(confirmRemoveAlias)}
        busy={busy}
      />
    </FormDialog>
  );
}
