import { Link } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import styles from "./OwnerMissingNote.module.css";

type OwnerCandidate = { company_id?: string | null; fund_id?: string | null; is_owner?: boolean; is_active?: boolean };
type Org = { id: string; kind: "company" | "fund"; is_active: boolean; needs_owner?: boolean };

/**
 * Una organización activa está sin dueño si el servidor la marca (`needs_owner`, D124) o si ninguna cuenta activa suya es dueña.
 * Con la lista de usuarios vacía (no cargó) no se afirma nada: una lista cargada siempre trae al menos al admin.
 */
export function isWithoutOwner(org: Org, users: OwnerCandidate[]): boolean {
  if (!org.is_active) return false;
  if (org.needs_owner === true && users.length === 0) return true;
  if (users.length === 0) return false;
  const field = org.kind === "company" ? "company_id" : "fund_id";
  return !users.some((u) => u[field] === org.id && u.is_owner && u.is_active !== false);
}

export function OwnerMissingNote({ org, users }: { org: Org; users: OwnerCandidate[] }) {
  if (!isWithoutOwner(org, users)) return null;
  return (
    // En una sola línea y al lado de los miembros: así las filas con y sin aviso miden lo mismo.
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-danger">
      <AlertCircle aria-hidden="true" className={styles.icon} />
      <span>
        Sin dueño.{" "}
        <Link to="/admin/users" className="underline underline-offset-2 hover:no-underline">
          Asignar desde Usuarios
        </Link>
      </span>
    </span>
  );
}
