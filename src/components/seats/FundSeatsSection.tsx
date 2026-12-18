import type { ReactNode } from "react";
import { useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Users } from "lucide-react";
import { Button, Card, CardRow, CardRows } from "@/components/ds";
import { EmptyState } from "@/components/EmptyState";
import { ReasonDialog } from "@/components/ReasonDialog";
import { SkeletonSection } from "@/components/SkeletonSection";
import {
  NO_SEATS_TEXT,
  SEATS_FULL_TEXT,
  assignFundSeat,
  listFundSeats,
  minPeriodMessage,
  releaseFundSeat,
  noQuotaWithSeatsText,
  seatsSummary,
  type SeatStartup,
  type SeatsData,
} from "@/lib/fundSeats";
import { LoadError } from "@/components/LoadError";
import { HttpError } from "@/lib/loadError";
import { redirectToLogin } from "@/lib/navigation";
import { formatPlanDate, useMyPlanQuery } from "@/lib/plans";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { BrandName } from "@/components/brand/BrandName";

// Seats Premium del fondo, en /conexiones (spec mvp-planes-seats-y-cobros 4.1 y 11.2). Trato de tú (D104).
// El dueño asigna y libera con motivo; el miembro solo lee. Los botones deshabilitados explican la causa, pero quien autoriza es el servidor.

const VIA_LABEL: Record<string, string> = { fund_link: "Creada por enlace", fund_invitation: "Creada por invitación" };
// El servidor ya bloquea asignar con el plan vencido; esto solo explica la consecuencia en seats. La causa, la fecha y el contacto están en el aviso de Conexiones.
const FUND_PLAN_EXPIRED_SEATS_TEXT = "Mientras el plan siga vencido, la cobertura Premium no da Premium y no puedes asignar cobertura Premium nueva.";
const NOTICE = "rounded-card border border-border bg-surface-sidebar px-4 py-3 text-base text-text";

type Target = { startup: SeatStartup; kind: "assign" | "release" };

export function FundSeatsSection({ isOwner, headerAction }: { isOwner: boolean; headerAction?: ReactNode }) {
  const qc = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ["fund-seats", "list"],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const r = await listFundSeats({ after: pageParam, limit: 50 });
      if (!r.ok) throw new HttpError(r.status);
      if (!r.data || typeof r.data.quota?.total !== "number") throw new HttpError(502); // fuera de contrato: no se inventa un cupo
      return r.data as SeatsData;
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    retry: false,
  });
  const [target, setTarget] = useState<Target | null>(null);
  // El plan del fondo es otra consulta (la misma que usa "Tu plan"): si no carga, la sección sigue sin aviso de vencimiento.
  const planQuery = useMyPlanQuery(true);
  const fundPlan = planQuery.data?.fund_plan;
  const planExpired = fundPlan?.state === "expired";
  // Sesión vencida: a /login conservando el destino (`?next=`), como el resto de las pantallas.
  useUnauthorizedRedirect(query.error instanceof HttpError ? query.error.status : planQuery.error instanceof HttpError ? planQuery.error.status : null);

  const pages = query.data?.pages ?? [];
  const quota = pages.length > 0 ? pages[pages.length - 1].quota : undefined;
  const minMonths = pages.length > 0 ? pages[0].min_months : null;
  const startups = pages.flatMap((p) => p.startups);
  const noQuota = !!quota && quota.total === 0;
  const full = !!quota && quota.total > 0 && quota.free <= 0;
  // Con seats ya asignados la sección se muestra siempre, aunque el cupo haya bajado a 0: el dueño tiene que poder verlos y liberarlos.
  const hasAssigned = !!quota && (quota.used > 0 || startups.some((s) => !!s.seat));
  const assignBlock = planExpired ? FUND_PLAN_EXPIRED_SEATS_TEXT : noQuota ? (hasAssigned ? noQuotaWithSeatsText(quota.used) : NO_SEATS_TEXT) : full ? SEATS_FULL_TEXT : null;

  // Sin nada asignado y sin cupo (el equipo aún no lo cargó) o sin startups a las que asignar, la sección no se muestra. Un error de carga sí se avisa.
  const hidden = !query.isError && (query.isLoading || (!!quota && (startups.length === 0 || (noQuota && !hasAssigned))));

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["fund-seats"] });
    void qc.invalidateQueries({ queryKey: ["my-plan"] });
  };

  const submit = async (reason: string): Promise<string | null> => {
    if (!target) return null;
    const res =
      target.kind === "assign" ? await assignFundSeat(target.startup.company_id, reason) : await releaseFundSeat(target.startup.company_id, reason);
    if (!res.ok) {
      // La lista pudo cambiar (conexión caída, cupo usado, período no cumplido): se vuelve a leer.
      if (res.status === 404 || res.status === 409) refresh();
      if (res.status === 401) {
        // La sesión venció con el diálogo abierto: se va a /login con el destino (nunca queda un "no pudimos" mudo).
        redirectToLogin();
      }
      return res.message;
    }
    toast.success(target.kind === "assign" ? "Cobertura Premium asignada." : "Cobertura Premium quitada.");
    setTarget(null);
    refresh();
    return null;
  };

  if (hidden) return null;

  return (
    <section aria-labelledby="fund-seats-title" className="space-y-3">
      <div>
        <div className="flex items-center justify-between gap-2">
          <h3 id="fund-seats-title" className="text-md font-medium text-text-secondary">
            Cobertura Premium
          </h3>
          {headerAction}
        </div>
        <p className="text-base text-text-secondary mt-1">
          La cobertura Premium da el plan Premium a una startup conectada a tu fondo, dentro de la cobertura Premium disponible que carga el equipo de <BrandName />.
          {minMonths ? ` Una vez asignada, solo puedes quitarla cuando termina el período mínimo de ${minMonths} ${minMonths === 1 ? "mes" : "meses"}.` : ""}
        </p>
      </div>

      {planExpired && (
        <p id="seats-plan-expired-notice" role="status" className={NOTICE} data-testid="seats-plan-expired">
          {FUND_PLAN_EXPIRED_SEATS_TEXT}
        </p>
      )}

      {query.isLoading ? (
        <div aria-label="Cargando cobertura Premium">
          <SkeletonSection rows={3} columns={3} />
        </div>
      ) : query.isError || !quota ? (
        <LoadError
          what="la cobertura Premium"
          status={query.error instanceof HttpError ? query.error.status : null}
          onRetry={() => void query.refetch()}
          forbiddenHint="Pide acceso al dueño del fondo."
          className="p-4"
        />
      ) : (
        <>
          <p role="status" className={NOTICE} data-testid="seats-summary">
            {seatsSummary(quota)}
            {full && ` ${SEATS_FULL_TEXT}`}
          </p>
          {startups.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Todavía no tienes startups conectadas a las que asignar cobertura Premium."
              description={isOwner ? "Cuando se conecte una startup, podrás darle el plan Premium desde aquí." : "Cuando se conecte una startup, el dueño del fondo podrá asignarle cobertura Premium."}
              className="p-8"
            />
          ) : (
            <Card>
            <CardRows aria-label="Cobertura Premium por startup conectada">
              {startups.map((s) => {
                const seat = s.seat;
                const name = s.company_name || "Startup sin nombre";
                const until = formatPlanDate(seat?.min_until);
                const since = formatPlanDate(seat?.assigned_at);
                const releaseWhy = seat && !seat.can_release ? minPeriodMessage(seat.min_until) : null;
                // Con el plan vencido la causa se dice una sola vez, en el aviso de arriba: en la fila basta el botón deshabilitado.
                const hint = seat ? releaseWhy : planExpired ? null : assignBlock;
                const hintId = `seat-hint-${s.company_id}`;
                return (
                  <CardRow key={s.company_id}>
                    <div className="flex w-full min-w-0 flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{name}</div>
                      <div className="text-xs text-text-secondary mt-1">
                        {seat ? `Con cobertura Premium${since ? ` desde el ${since}` : ""}${until ? ` · Período mínimo hasta el ${until} (UTC)` : ""}` : "Sin cobertura Premium"}
                        {s.via && VIA_LABEL[s.via] ? ` · ${VIA_LABEL[s.via]}` : ""}
                      </div>
                      {isOwner && hint && (
                        <div id={hintId} className="text-xs text-text-secondary mt-1">
                          {hint}
                        </div>
                      )}
                    </div>
                    {isOwner && (
                      <div className="shrink-0">
                        {seat ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={!seat.can_release}
                            aria-describedby={releaseWhy ? hintId : undefined}
                            aria-label={`Quitar cobertura Premium a ${name}`}
                            onClick={() => setTarget({ startup: s, kind: "release" })}
                          >
                            Quitar cobertura Premium
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            disabled={!!assignBlock}
                            aria-describedby={assignBlock ? (planExpired ? "seats-plan-expired-notice" : hintId) : undefined}
                            aria-label={`Asignar cobertura Premium a ${name}`}
                            onClick={() => setTarget({ startup: s, kind: "assign" })}
                          >
                            Asignar
                          </Button>
                        )}
                      </div>
                    )}
                    </div>
                  </CardRow>
                );
              })}
            </CardRows>
            </Card>
          )}
          {query.hasNextPage && (
            <Button size="sm" variant="ghost"onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
              {query.isFetchingNextPage ? "Cargando…" : "Ver más startups"}
            </Button>
          )}
        </>
      )}

      {target && (
        <ReasonDialog
          size="narrow"
          idPrefix="seat"
          title={target.kind === "assign" ? "Asignar cobertura Premium" : "Quitar cobertura Premium"}
          description={
            target.kind === "assign"
              ? `Vas a asignar cobertura Premium a ${target.startup.company_name || "esta startup"}. Después del período mínimo podrás quitarla.`
              : `Vas a quitar la cobertura Premium de ${target.startup.company_name || "esta startup"}. La cobertura Premium vuelve a quedar disponible.`
          }
          submitLabel={target.kind === "assign" ? "Asignar cobertura Premium" : "Quitar cobertura Premium"}
          onSubmit={submit}
          onClose={() => setTarget(null)}
        />
      )}
    </section>
  );
}
