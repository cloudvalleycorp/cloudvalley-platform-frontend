import { CardMessage } from "@/components/ds";
import { OrganizationProfileView } from "@/components/profile/OrganizationProfileView";
import { useCounterpartProfile } from "@/lib/counterpartProfile";
import type { FundTaskSummary } from "@/components/connections/FundProfilePanel";

/** Perfil del fondo desplegado bajo su fila de Conexiones: sin cambiar de pantalla ni abrir un panel. Se carga al abrirlo. */
export function FundProfileInline({ fundId, tasks, tasksFailed }: { fundId: string; tasks: FundTaskSummary | null; tasksFailed: boolean }) {
  const profile = useCounterpartProfile(fundId, true);
  return (
    <div className="border-t border-border pt-4 space-y-4" data-testid="fund-profile-inline">
      {profile.data ? (
        <OrganizationProfileView kind="fund" profile={profile.data.profile} embedded />
      ) : profile.isLoading ? (
        <p role="status" className="text-base text-text-secondary">Cargando el perfil…</p>
      ) : (
        <CardMessage tone="error" onRetry={() => void profile.refetch()}>
          No pudimos cargar el perfil del fondo ahora. Vuelve a intentarlo en unos minutos.
        </CardMessage>
      )}
      <div>
        <p className="text-xs text-text-secondary">Tareas que te pidió</p>
        <p className="text-base text-text">
          {tasksFailed
            ? "No pudimos cargar las tareas ahora."
            : tasks === null
              ? "Cargando…"
              : tasks.requested === 0
                ? "Todavía no te pidió ninguna tarea."
                : `${tasks.requested} en total: ${tasks.pending} pendiente${tasks.pending === 1 ? "" : "s"} y ${tasks.done} hecha${tasks.done === 1 ? "" : "s"}.`}
        </p>
      </div>
    </div>
  );
}
