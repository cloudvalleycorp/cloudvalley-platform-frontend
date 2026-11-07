import { AppLayout } from "@/components/AppLayout";
import { WrongRoleContent, type WrongRoleArea } from "@/components/WrongRoleContent";

export { homeForRole, type WrongRoleArea } from "@/components/WrongRoleContent";

/**
 * Pantalla de un perfil que abrió una ruta de otro perfil (por ejemplo una startup en la pantalla del fondo).
 * Explica por qué no se ve y ofrece el camino a su pantalla de inicio. No muestra datos del usuario.
 */
export function WrongRoleScreen({ area = "fund" }: { area?: WrongRoleArea }) {
  return (
    <AppLayout>
      <WrongRoleContent area={area} />
    </AppLayout>
  );
}
