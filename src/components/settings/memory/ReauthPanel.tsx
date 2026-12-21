import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ds";
import { loginUrlFor } from "@/lib/memoria";
import { memoriaText } from "@/lib/memoriaText";

/** Panel en línea de reautenticación (sección 4.4): lleva al ingreso y vuelve al bloque (`next`, Memoria por defecto). La intención no se guarda. Sin borde propio. */
export function ReauthPanel({ body = memoriaText.reauth_body, next = "/settings/memoria" }: { body?: string; next?: string }) {
  const navigate = useNavigate();
  return (
    <div role="alert" className="space-y-2" data-testid="memory-reauth">
      <p className="text-base font-medium text-text">{memoriaText.reauth_title}</p>
      <p className="text-base text-text-secondary">{body}</p>
      <Button size="sm" variant="secondary" onClick={() => navigate(loginUrlFor(next))}>
        {memoriaText.reauth_action}
      </Button>
    </div>
  );
}
