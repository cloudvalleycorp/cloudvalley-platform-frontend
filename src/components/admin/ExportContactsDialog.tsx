import { useState } from "react";
import { toast } from "sonner";
import { SelectField } from "@/components/ds";
import { ReasonDialog } from "@/components/ReasonDialog";
import { CONTACT_ROLES, downloadCsv, exportContacts, type ContactRole } from "@/lib/contactsExport";
import { redirectToLogin } from "@/lib/navigation";

/** Admin: descargar los contactos a los que se les puede escribir (ADR-0036). El servidor decide quién entra, exige motivo y registra quién, cuántos y a quiénes. */
export function ExportContactsDialog({ selectedIds, onClose }: { selectedIds: string[]; onClose: () => void }) {
  const [onlyNews, setOnlyNews] = useState(true);
  const [role, setRole] = useState<ContactRole>("all");
  const selection = selectedIds.length;

  const submit = async (reason: string): Promise<string | null> => {
    const res = await exportContacts({ onlyNews, role, reason, userIds: selection > 0 ? selectedIds : null });
    if (res.ok === false) {
      if (res.status === 401) redirectToLogin();
      return res.message;
    }
    downloadCsv(res.filename, res.csv);
    toast.success(res.count === 1 ? "Exportaste 1 contacto." : `Exportaste ${res.count} contactos.`);
    onClose();
    return null;
  };

  return (
    <ReasonDialog
      size="narrow"
      idPrefix="export-contacts"
      title="Exportar contactos"
      description={
        selection > 0
          ? `Vas a exportar solo ${selection === 1 ? "la persona seleccionada" : `las ${selection} personas seleccionadas`} en la tabla que cumplan estas condiciones.`
          : "Vas a exportar a todas las personas que cumplan estas condiciones. Para elegir algunas, selecciónalas antes en la tabla."
      }
      submitLabel="Descargar archivo"
      busyLabel="Preparando…"
      onSubmit={submit}
      onClose={onClose}
    >
      <SelectField id="export-contacts-type" label="Tipo de envío" value={onlyNews ? "news" : "notice"} onChange={(e) => setOnlyNews(e.target.value === "news")}>
        <option value="news">Novedades y marketing</option>
        <option value="notice">Aviso obligatorio del servicio</option>
      </SelectField>
      <p role="status" className="text-base text-text">
        {onlyNews
          ? "Solo quienes aceptaron recibir novedades. No incluye a quienes pidieron no recibir correos."
          : "Todas las personas con cuenta, también quienes no quieren novedades. Úsalo solo para avisos que no son opcionales, sin ninguna promoción."}
      </p>
      <SelectField id="export-contacts-role" label="Rol" value={role} onChange={(e) => setRole(e.target.value as ContactRole)}>
        {CONTACT_ROLES.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </SelectField>
      <p className="text-base text-text-secondary">
        Quedan fuera las cuentas desactivadas, eliminadas o de prueba, las organizaciones dadas de baja y quienes nunca ingresaron. El archivo tiene datos personales: queda registrado quién lo descargó, cuándo, cuántos contactos y a quiénes incluye.
      </p>
    </ReasonDialog>
  );
}
