import { Users } from "lucide-react";
import { Button } from "@/components/ds";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Member = { user_id: string; full_name: string | null; email: string };

export function MembersCell({ members }: { members: Member[] }) {
  if (members.length === 0) {
    return <span className="text-xs text-text-secondary">Sin miembros</span>;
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
        <div className="space-y-2 max-h-list overflow-y-auto">
          {members.map((m) => (
            <div key={m.user_id} className="text-base">
              <div className="font-medium text-text truncate">{m.full_name || m.email}</div>
              {m.full_name && (
                <div className="text-xs text-text-secondary truncate">{m.email}</div>
              )}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
