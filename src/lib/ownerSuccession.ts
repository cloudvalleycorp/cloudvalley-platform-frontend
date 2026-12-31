/**
 * Qué pasa con el rol de dueño al desactivar a una persona dueña. Misma regla que el servidor
 * (shared/owner_succession.py `plan`): si queda otro dueño activo no cambia nada; si no, pasa al miembro activo
 * más antiguo por `created_at` (sin fecha, después; entre iguales, por id); si no queda nadie, la organización queda sin personas activas.
 */
type SuccessionUser = {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  company_id: string | null;
  company_name: string | null;
  fund_id: string | null;
  fund_name: string | null;
  is_owner?: boolean;
  is_active: boolean;
  created_at: string | null;
};

const displayName = (u: Pick<SuccessionUser, "full_name" | "email">) => u.full_name || u.email;

function createdAtMs(u: SuccessionUser): number {
  if (!u.created_at) return Number.POSITIVE_INFINITY;
  const ms = new Date(u.created_at).getTime();
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
}

/** Frase que se muestra solo si aplica, o null si desactivar a esta persona no cambia el rol de dueño. */
export function ownerDeactivationNote(users: SuccessionUser[], target: SuccessionUser): string | null {
  if (!target.is_owner || !target.is_active || target.role === "admin") return null;
  const isCompany = target.role === "user";
  const orgId = isCompany ? target.company_id : target.fund_id;
  if (!orgId) return null;
  const orgName = (isCompany ? target.company_name : target.fund_name) || (isCompany ? "su startup" : "su fondo");
  const others = users.filter(
    (u) => u.user_id !== target.user_id && u.role === target.role && (isCompany ? u.company_id : u.fund_id) === orgId && u.is_active,
  );
  if (others.length === 0) return `${orgName} queda sin ninguna persona activa. Nadie de su equipo podrá entrar.`;
  if (others.some((u) => u.is_owner)) return null;
  const successor = [...others].sort((a, b) => createdAtMs(a) - createdAtMs(b) || a.user_id.localeCompare(b.user_id))[0];
  return `${displayName(successor)} pasa a ser dueño de ${orgName}, por ser el miembro activo más antiguo. Si reactivas a ${displayName(target)}, vuelve como miembro: tendrás que devolverle el rol desde Editar.`;
}
