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

/** Frase para el diálogo cuando el formulario de edición tenía otros cambios sin guardar. */
export const OTHER_CHANGES_NOT_SAVED = "Los demás cambios de este formulario no se guardan.";
