import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/FormDialog";
import { useAuth } from "@/contexts/AuthContext";
import { PLAN_CONTACT_EMAIL } from "@/lib/plans";

// "Tus datos" (D124): pedidos por correo a team@cloudvalley.vc. No hay borrado en la app: cada opción explica qué pasa y abre un correo redactado,
// sin datos de la persona ni de la organización (la identidad sale del correo desde el que se escribe). Funciona con la aceptación legal pendiente.

export const DATA_REQUEST_DEADLINE = "Se ejecuta en 5 días hábiles desde que confirmemos tu identidad.";

export type DataRequest = { id: "account" | "organization" | "copy"; label: string; explanation: string };

const ACCOUNT: DataRequest = {
  id: "account",
  label: "Eliminar mi cuenta",
  explanation:
    "Se borran tu perfil, tu correo, tu foto, tus conversaciones con el Asistente y tu conexión con Google. Lo que cargaste queda en la startup o el fondo a nombre de 'Persona eliminada' y la organización sigue operando. Si eres la única persona, la organización conserva sus datos, deja de compartir y espera que se le asigne un dueño.",
};
const COPY: DataRequest = { id: "copy", label: "Pedir una copia de mis datos", explanation: "Pides una copia de tus datos. No se borra ni se cambia nada." };
const organizationRequest = (kind: "startup" | "fondo"): DataRequest => ({
  id: "organization",
  label: kind === "startup" ? "Eliminar la startup" : "Eliminar el fondo",
  explanation: kind === "startup" ? "La startup se desactiva y sus datos se borran a los 30 días." : "El fondo se desactiva y sus datos se borran a los 30 días.",
});

/** Pedidos disponibles: cuenta para todos salvo admin; la organización solo para su dueño; la copia para todos. */
export function dataRequestsFor(who: { role: string | null; company_id?: string | null; fund_id?: string | null; is_owner?: boolean }): DataRequest[] {
  const out: DataRequest[] = [];
  if (who.role !== "admin") out.push(ACCOUNT);
  if (who.is_owner && who.role === "user" && who.company_id) out.push(organizationRequest("startup"));
  if (who.is_owner && who.role === "investor" && who.fund_id) out.push(organizationRequest("fondo"));
  out.push(COPY);
  return out;
}

/** Correo redactado: tipo de pedido y espacio para escribir. */
export function dataRequestMailto(label: string): string {
  const subject = `Pedido de datos: ${label}`;
  const body = `Tipo de pedido: ${label}\n\nEnvío este correo desde la dirección de mi cuenta.\n\nDetalle (opcional):\n`;
  return `mailto:${PLAN_CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function DataRequestList() {
  const { role, company_id, fund_id, is_owner } = useAuth();
  const [open, setOpen] = useState<DataRequest | null>(null);

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(PLAN_CONTACT_EMAIL);
      toast.success("Dirección copiada.");
    } catch {
      toast.error("No pudimos copiar la dirección. Selecciónala y cópiala a mano.");
    }
  };

  return (
    <>
      <div className="flex flex-col items-start gap-2">
        {dataRequestsFor({ role, company_id, fund_id, is_owner }).map((r) => (
          <Button key={r.id} type="button" variant="outline" className="min-h-11" onClick={() => setOpen(r)}>
            {r.label}
          </Button>
        ))}
      </div>
      {open && (
        <FormDialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          title={open.label}
          description={open.explanation}
          footer={
            <>
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => setOpen(null)}>
                Volver
              </Button>
              <Button asChild className="min-h-11">
                <a href={dataRequestMailto(open.label)}>Abrir correo</a>
              </Button>
            </>
          }
        >
          <p className="text-sm text-foreground">{DATA_REQUEST_DEADLINE}</p>
          <p className="text-sm text-muted-foreground">Si el correo no se abre, escribe desde el correo de tu cuenta a esta dirección:</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="select-all break-all text-sm font-medium text-foreground">{PLAN_CONTACT_EMAIL}</span>
            <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => void copyAddress()}>
              <Copy size={14} className="mr-1" aria-hidden="true" /> Copiar dirección
            </Button>
          </div>
        </FormDialog>
      )}
    </>
  );
}
