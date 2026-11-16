import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { entityWords } from "@/lib/membership";

/**
 * Salidas para una persona sin startup ni fondo (D106: el plan y los créditos son de la organización).
 * Reutiliza los caminos de NoMembershipScreen: el dueño nuevo de una startup crea desde el onboarding (D74);
 * unirse con un código y crear un fondo viven en la pantalla "sin organización" de cada rol.
 */
export function NoOrganizationActions({
  role,
  onNavigate,
}: {
  role: "user" | "investor";
  /** Se llama justo antes de navegar (p. ej. para cerrar un panel). */
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const w = entityWords(role === "investor");
  const go = (to: string) => {
    onNavigate?.();
    navigate(to);
  };
  const home = role === "user" ? "/dashboard" : "/overview";
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => go(role === "user" ? "/onboarding" : home)}>Crear mi {w.noun}</Button>
      <Button variant="outline" onClick={() => go(home)}>
        Unirme con un código
      </Button>
    </div>
  );
}
