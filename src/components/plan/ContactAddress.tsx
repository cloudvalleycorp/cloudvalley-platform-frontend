import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PLAN_CONTACT_EMAIL } from "@/lib/plans";

/** La dirección del equipo siempre visible como texto, con "Copiar dirección" (para quien no tiene cliente de correo). Trato formal (D97). */
export function ContactAddress({ label = "Escriba al equipo a", informal = false }: { label?: string; informal?: boolean }) {
  const [message, setMessage] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(PLAN_CONTACT_EMAIL);
      setMessage("Dirección copiada.");
    } catch {
      setMessage(informal ? "No se pudo copiar. Selecciónala y cópiala a mano." : "No se pudo copiar. Puede seleccionarla y copiarla a mano.");
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="text-sm text-muted-foreground">
        {label} <span className="inline-block max-w-full font-medium text-foreground break-all">{PLAN_CONTACT_EMAIL}</span>
      </p>
      <Button type="button" variant="ghost" size="sm" onClick={copy} className="text-primary-dark">
        {message === "Dirección copiada." ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        Copiar dirección
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {message}
      </span>
    </div>
  );
}
