import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ds";
import { loginUrlFor } from "@/lib/memoria";
import { memoriaText } from "@/lib/memoriaText";

/** Panel en línea de reautenticación (sección 4.4): lleva al ingreso y vuelve a Memoria. La intención no se guarda. Sin borde propio. */
export function ReauthPanel({ body = memoriaText.reauth_body }: { body?: string }) {
  const navigate = useNavigate();
  return (
    <div role="alert" className="space-y-2" data-testid="memory-reauth">
      <p className="text-base font-medium text-text">{memoriaText.reauth_title}</p>
      <p className="text-base text-text-secondary">{body}</p>
      <Button size="sm" variant="secondary" onClick={() => navigate(loginUrlFor("/settings/memoria"))}>
        {memoriaText.reauth_action}
      </Button>
    </div>
  );
}
