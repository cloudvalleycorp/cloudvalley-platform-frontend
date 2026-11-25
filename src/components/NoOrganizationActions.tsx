import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { entityWords } from "@/lib/membership";
import { planContactMailto } from "@/lib/plans";

/**
 * Salidas para una persona sin startup ni fondo (D106: el plan y los créditos son de la organización).
 * Crear la organización propia se ofrece en NoMembershipScreen solo si `onboarding.can_create` lo permite. "Unirme con un código"
 * abre el formulario de código de NoMembershipScreen (?unirme=1) en la pantalla de inicio de cada rol.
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
  const home = role === "user" ? "/dashboard" : "/overview";
  const join = () => {
    onNavigate?.();
    navigate(`${home}?unirme=1`);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild>
        <a href={planContactMailto(`Alta de ${w.noun} en CloudValley`)}>Hablar con el equipo</a>
      </Button>
      <Button variant="outline" onClick={join}>
        Unirme con un código
      </Button>
    </div>
  );
}
