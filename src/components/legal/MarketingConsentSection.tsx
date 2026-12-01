import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { SectionCard } from "@/components/SectionCard";
import { Button, Switch } from "@/components/ds";
import { useAuth } from "@/contexts/AuthContext";
import { redirectToLogin } from "@/lib/navigation";
import { setMarketing } from "@/lib/legal";

const SAVE_ERROR = "No pudimos guardar el cambio. Sigue como estaba: vuelve a intentarlo.";
const INACTIVE_ERROR = "Por ahora no se pueden activar las novedades. Retirarlas siempre se puede.";

/**
 * Consentimiento de marketing en Configuración: darlo o retirarlo. Solo si get-session trae `marketing_label`
 * (nunca para admin; ausente en un backend anterior o con el modo apagado).
 */
export function MarketingConsentSection({ headerAction }: { headerAction?: ReactNode } = {}) {
  const { legal, applyLegalAcceptance } = useAuth();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ message: string; value: boolean } | null>(null);
  const inflight = useRef(false);
  if (!legal?.marketing_label) return null;
  const on = legal.marketing_opt_in === true;

  const save = async (value: boolean) => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setFailed(null);
    const res = await setMarketing(value);
    inflight.current = false;
    setBusy(false);
    if (res.ok === true) {
      applyLegalAcceptance(legal.pending, res.marketingOptIn);
      toast.success(value ? "Vas a recibir novedades por correo." : "Ya no vas a recibir novedades por correo.");
      return;
    }
    if (res.reason === "session") {
      redirectToLogin();
      return;
    }
    setFailed({ message: res.reason === "inactive" ? INACTIVE_ERROR : SAVE_ERROR, value });
  };

  return (
    <SectionCard title="Novedades por correo" action={headerAction}>
      <Switch id="marketing-consent" label={legal.marketing_label} checked={on} disabled={busy} onCheckedChange={(v) => void save(v)} />
      {failed && (
        <div role="alert" className="mt-3 space-y-2">
          <p className="text-base text-danger">{failed.message}</p>
          {failed.message === SAVE_ERROR && (
            <Button onClick={() => void save(failed.value)} disabled={busy}>
              Reintentar
            </Button>
          )}
        </div>
      )}
    </SectionCard>
  );
}
