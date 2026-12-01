import { Badge } from "@/components/ds";

export type UserRole = "admin" | "user" | "investor";

// El rol es un dato, no un estado: los tres van como pill neutra y se distinguen por el texto.
const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  user: "Usuario",
  investor: "Fondo",
};

export function RoleBadge({ role }: { role: UserRole }) {
  return <Badge>{ROLE_LABELS[role]}</Badge>;
}
