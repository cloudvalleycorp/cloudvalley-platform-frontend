import { Link } from "react-router-dom";
import { Users } from "lucide-react";
import { ActionLink, Badge, Button } from "@/components/ds";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Member = { user_id: string; full_name: string | null; email: string; is_owner?: boolean };

export function MembersCell({ members }: { members: Member[] }) {
  if (members.length === 0) {
    // Mismo alto que el botón de miembros: las filas con y sin miembros miden lo mismo.
    return <span className="inline-flex min-h-btn-sm items-center text-xs text-text-secondary">Sin miembros</span>;
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="sm">
          <Users aria-hidden="true" />
          {members.length} {members.length === 1 ? "miembro" : "miembros"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-surface-xs">
        <div className="space-y-4 max-h-list overflow-y-auto p-1">
          {members.map((m) => (
            <div key={m.user_id} className="text-base space-y-1">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 font-medium text-text truncate">{m.full_name || m.email}</div>
                <Badge className="shrink-0">{m.is_owner ? "Dueño" : "Miembro"}</Badge>
              </div>
              {m.full_name && (
                <div className="text-xs text-text-secondary truncate">{m.email}</div>
              )}
              {/* El correo viaja en el estado del router, nunca en la URL (la analítica registra la URL). */}
              <ActionLink asChild className="text-xs">
                <Link to="/admin/users" state={{ userSearch: m.email }} aria-label={`Ver en Usuarios: ${m.full_name || m.email}`}>
                  Ver en Usuarios
                </Link>
              </ActionLink>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
