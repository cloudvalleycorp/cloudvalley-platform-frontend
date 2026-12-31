/**
 * Consecuencias de desactivar o eliminar una startup o un fondo (una sola lista para ambos diálogos).
 * Eliminar y desactivar son la misma operación en el servidor: se desactiva ahora y se borra a los 30 días
 * (verificado en manage-companies `_deactivate_company`, manage-funds y shared/org_deactivation.py).
 */
export type OrgKind = "company" | "fund";

export function orgDeactivationConsequences(kind: OrgKind): string[] {
  if (kind === "company") {
    return [
      "Se desactiva ahora y se borra definitivamente en 30 días. Hasta entonces la puedes reactivar desde Editar.",
      "Sus miembros se desvinculan de la startup y se les cierra la sesión. Sus cuentas no se eliminan.",
      "Sus conexiones con fondos se cierran: lo compartido con ellos deja de verse y se libera el cupo de cada fondo. Se cancelan las solicitudes e invitaciones pendientes.",
      "Al reactivarla vuelven los miembros que sigan sin organización. Las conexiones no se restablecen: hay que conectarlas de nuevo.",
    ];
  }
  return [
    "Se desactiva ahora y se borra definitivamente en 30 días. Hasta entonces lo puedes reactivar desde Editar.",
    "Sus miembros se desvinculan del fondo y se les cierra la sesión. Sus cuentas no se eliminan.",
    "Se desconecta de todas sus startups, que dejan de compartirle información. Se cancelan las solicitudes e invitaciones pendientes.",
    "Al reactivarlo vuelven los miembros que sigan sin organización. Las conexiones no se restablecen: hay que conectarlas de nuevo.",
  ];
}

/** Aviso de éxito tras desactivar (o eliminar) una organización. */
export function orgDeactivatedNotice(kind: OrgKind): string {
  return kind === "company"
    ? "Startup desactivada. Se borra definitivamente en 30 días; hasta entonces la puedes reactivar desde Editar."
    : "Fondo desactivado. Se borra definitivamente en 30 días; hasta entonces lo puedes reactivar desde Editar.";
}

/**
 * Aviso de éxito tras eliminar una organización. Si ya estaba inactiva, el servidor conserva su fecha original de borrado:
 * no se promete un plazo nuevo de 30 días.
 */
export function orgRemovedNotice(kind: OrgKind, wasActive: boolean): string {
  if (wasActive) return orgDeactivatedNotice(kind);
  return kind === "company" ? "Startup eliminada. Conserva su fecha de borrado." : "Fondo eliminado. Conserva su fecha de borrado.";
}

/** Texto del diálogo de eliminar una organización que ya está inactiva (reemplaza a la lista de consecuencias). */
export function orgAlreadyInactiveText(kind: OrgKind): string {
  return kind === "company"
    ? "Ya está inactiva. Eliminarla no cambia su fecha de borrado. Hasta entonces la puedes reactivar desde Editar."
    : "Ya está inactivo. Eliminarlo no cambia su fecha de borrado. Hasta entonces lo puedes reactivar desde Editar.";
}

/** Frase para el diálogo de eliminar en bloque cuando la selección incluye startups ya inactivas. */
export const BULK_INACTIVE_KEEP_DATE = "Las que ya están inactivas conservan su fecha de borrado.";

/** Diálogo de eliminar en bloque cuando todas las seleccionadas ya están inactivas (no hay lista de consecuencias). */
export function bulkAllInactiveText(count: number): string {
  return count === 1
    ? "Ya está inactiva. Eliminarla no cambia su fecha de borrado. Hasta entonces la puedes reactivar desde Editar."
    : "Ya están inactivas. Eliminarlas no cambia su fecha de borrado. Hasta entonces las puedes reactivar desde Editar.";
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** Aviso de éxito de eliminar startups en bloque: el plazo de 30 días solo aplica a las que estaban activas. */
export function bulkRemovedNotice(activeCount: number, inactiveCount: number): string {
  const total = activeCount + inactiveCount;
  const head = `${total} startup${plural(total, "", "s")} eliminada${plural(total, "", "s")}.`;
  if (inactiveCount === 0) return `${head} ${plural(total, "Se borra", "Se borran")} definitivamente en 30 días.`;
  if (activeCount === 0) return `${head} ${plural(total, "Conserva", "Conservan")} su fecha de borrado.`;
  return `${head} Las que estaban activas se borran definitivamente en 30 días; las que ya estaban inactivas conservan su fecha de borrado.`;
}

/** Avisos de desactivar startups en bloque. */
export function bulkDeactivatedNotice(count: number): string {
  return `${count} startup${plural(count, "", "s")} desactivada${plural(count, "", "s")}. ${plural(count, "Se borra", "Se borran")} definitivamente en 30 días; hasta entonces ${plural(count, "la", "las")} puedes reactivar desde Editar.`;
}

export function bulkDeactivateFailedNotice(names: string[]): string {
  return `No pudimos desactivar ${names.length} startup${plural(names.length, "", "s")}: ${names.join(", ")}. Vuelve a intentarlo.`;
}

/** Frase para el diálogo cuando el formulario de edición tenía otros cambios sin guardar. */
export const OTHER_CHANGES_NOT_SAVED = "Los demás cambios de este formulario no se guardan.";
