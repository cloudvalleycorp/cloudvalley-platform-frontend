import { Badge } from "@/components/ds";

export type UserRole = "admin" | "user" | "investor";

// El rol es un dato, no un estado: los tres van como pill neutra y se distinguen por el texto.
const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  user: "Founder",
  investor: "Fondo",
};

/** Mismos nombres que la app (glosario: Founder y fondo). `isOwner` suma la condición de dueño de la startup o del fondo; el admin no la tiene. */
export function RoleBadge({ role, isOwner = false }: { role: UserRole; isOwner?: boolean }) {
  return <Badge>{isOwner && role !== "admin" ? `${ROLE_LABELS[role]}, dueño` : ROLE_LABELS[role]}</Badge>;
}
