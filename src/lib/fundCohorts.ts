import { useQuery } from "@tanstack/react-query";
import { HttpError, retryUnlessClientError } from "@/lib/loadError";
import { UPDATE_CONNECTION_URL } from "@/lib/connections";
import { MANAGE_FUND_INVITATIONS_URL, postJson, send } from "@/lib/fundInvitations";

// Cohortes del fondo: lista controlada por el fondo y asignación a cada conexión.
// Contrato real: `manage-fund-invitations` (create_cohort, rename_cohort, archive_cohort, unarchive_cohort, delete_cohort, set_connection_cohort,
// GET entity=cohorts), `list-connections` (fund_cohort, my_cohort, cohort_options) y `update-connection` (set_my_cohort).
// El nombre de una cohorte es texto de un tercero (el fondo): se muestra siempre como texto de React, nunca como HTML.

export const MAX_COHORTS = 50;
export const COHORT_NAME_MAX = 40;
export const COHORT_NONE = "none";

export type FundCohort = { id: string; name: string; archived: boolean };
/** Cohorte de una conexión vista por el PROPIO fondo. `changed_by` solo viene si la última edición la hizo la startup. */
export type ConnectionFundCohort = FundCohort & { changed_by: { role: "startup_owner"; at: string | null } | null };
/** Cohorte que ve la startup en cada fondo conectado y las activas de ese fondo para elegir. */
export type MyCohort = { id: string; name: string };

export function listFundCohorts() {
  return send<{ cohorts: FundCohort[] }>(`${MANAGE_FUND_INVITATIONS_URL}?entity=cohorts`, {});
}
export const createFundCohort = (name: string) => postJson<FundCohort>(MANAGE_FUND_INVITATIONS_URL, { action: "create_cohort", name });
export const renameFundCohort = (id: string, name: string) => postJson<FundCohort>(MANAGE_FUND_INVITATIONS_URL, { action: "rename_cohort", cohort_id: id, name });
export const setFundCohortArchived = (id: string, archived: boolean) =>
  postJson<FundCohort>(MANAGE_FUND_INVITATIONS_URL, { action: archived ? "archive_cohort" : "unarchive_cohort", cohort_id: id });
export const deleteFundCohort = (id: string) => postJson<{ id: string; deleted: boolean }>(MANAGE_FUND_INVITATIONS_URL, { action: "delete_cohort", cohort_id: id });
/** `cohortId = null` quita la cohorte de la conexión. */
export const setConnectionCohort = (companyId: string, cohortId: string | null) =>
  postJson<{ company_id: string; cohort_id: string | null }>(MANAGE_FUND_INVITATIONS_URL, { action: "set_connection_cohort", company_id: companyId, cohort_id: cohortId });
/** Lo usa la startup (solo el dueño): elige entre las cohortes activas del fondo con el que está conectada. */
export const setMyCohort = (fundId: string, cohortId: string | null) =>
  postJson<{ fund_id: string; cohort_id: string | null }>(UPDATE_CONNECTION_URL, { action: "set_my_cohort", fund_id: fundId, cohort_id: cohortId });

export const FUND_COHORTS_KEY = ["fund-cohorts"] as const;

/** Lista de cohortes del propio fondo (dueño y miembros leen). `enabled` evita pedirla a otros roles. */
export function useFundCohortsQuery(enabled: boolean) {
  return useQuery({
    queryKey: FUND_COHORTS_KEY,
    queryFn: async () => {
      const r = await listFundCohorts();
      if (!r.ok) throw new HttpError(r.status);
      return Array.isArray(r.data?.cohorts) ? r.data.cohorts : [];
    },
    enabled,
    staleTime: 15_000,
    retry: retryUnlessClientError,
  });
}

export const activeCohorts = (cohorts: FundCohort[] | undefined) => (cohorts ?? []).filter((c) => !c.archived);

/** Validación local del nombre (el servidor decide): hasta 40 caracteres, sin saltos de línea ni caracteres de control. */
export function cohortNameError(raw: string): string | null {
  const name = raw.split(/\s+/).filter(Boolean).join(" ");
  if (!name) return "Escribe un nombre para la cohorte.";
  if (name.length > COHORT_NAME_MAX) return `El nombre puede tener hasta ${COHORT_NAME_MAX} caracteres.`;
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(raw.trim())) return "El nombre no puede tener saltos de línea ni caracteres de control.";
  return null;
}

/** Filtro por cohorte: `undefined` = todas, COHORT_NONE = sin cohorte, otro valor = id de la cohorte. */
export function matchesCohortFilter(cohort: { id: string } | null | undefined, filter: string | undefined): boolean {
  if (!filter) return true;
  if (filter === COHORT_NONE) return !cohort;
  return cohort?.id === filter;
}

export const CHANGED_BY_STARTUP_LABEL = "Cambiada por la startup";
