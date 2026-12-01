import { Link } from "react-router-dom";
import { Landmark } from "lucide-react";
import { ActionLink } from "@/components/ds";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { safeHttpUrl } from "@/lib/safeUrl";
import type { Connection } from "@/lib/connections";

export type FundTaskSummary = { requested: number; pending: number; done: number };

function longDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className="text-base text-text">{children}</dd>
    </div>
  );
}

/**
 * Perfil mínimo de un fondo conectado, para la startup (F.2, D96). Solo con lo que `list-connections` y el Roadmap ya entregan:
 * tesis, sitio, LinkedIn, desde cuándo están conectados, reportes que le compartió y tareas que le pidió.
 * No muestra plan, tope ni pagador del fondo. Tiene enlace profundo (`?panel=fondo-<id>`).
 */
export function FundProfilePanel({
  connection,
  sharedReports,
  tasks,
  tasksFailed,
  onClose,
}: {
  connection: Connection;
  /** Nombres de los reportes compartidos con este fondo; null si quien mira no es el dueño (no los puede consultar). */
  sharedReports: string[] | null;
  tasks: FundTaskSummary | null;
  tasksFailed: boolean;
  onClose: () => void;
}) {
  const site = safeHttpUrl(connection.counterpart_website_url);
  const linkedin = safeHttpUrl(connection.counterpart_linkedin_url);
  // S-D2: el logo también viene del servidor; solo se usa si es http(s).
  const logo = safeHttpUrl(connection.counterpart_logo_url);
  const since = longDate(connection.responded_at ?? connection.created_at);

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-3">
            <Avatar className="rounded-btn shrink-0">
              {logo && <AvatarImage src={logo} alt="" />}
              <AvatarFallback className="rounded-btn bg-surface-sidebar text-text-secondary"><Landmark size={16} strokeWidth={1.5} /></AvatarFallback>
            </Avatar>
            <span className="min-w-0 truncate">{connection.counterpart_name}</span>
          </SheetTitle>
          <SheetDescription>Perfil del fondo y lo que compartes con él.</SheetDescription>
        </SheetHeader>

        <dl className="mt-6 space-y-4">
          {connection.counterpart_vertical && <Row label="Tesis">{connection.counterpart_vertical}</Row>}
          {site && (
            <Row label="Sitio">
              <ActionLink href={site} target="_blank" rel="noopener noreferrer" className="break-all">
                {site.replace(/^https?:\/\//i, "").replace(/\/$/, "")}
              </ActionLink>
            </Row>
          )}
          {linkedin && (
            <Row label="LinkedIn">
              <ActionLink href={linkedin} target="_blank" rel="noopener noreferrer" className="break-all">
                Perfil de LinkedIn
              </ActionLink>
            </Row>
          )}
          {!connection.counterpart_vertical && !site && !linkedin && (
            <p className="text-base text-text-secondary">El fondo todavía no completó su perfil.</p>
          )}
          {since && <Row label="Conectados desde">{since}</Row>}

          <Row label="Reportes que le has compartido">
            {sharedReports === null ? (
              <span className="text-text-secondary">Los reportes compartidos los ve el dueño de la startup.</span>
            ) : sharedReports.length === 0 ? (
              <span className="text-text-secondary">Todavía no le has compartido ningún reporte.</span>
            ) : (
              <ul className="list-disc pl-5">
                {sharedReports.map((n, i) => (
                  <li key={`${n}-${i}`}>{n}</li>
                ))}
              </ul>
            )}
          </Row>

          <Row label="Tareas que te pidió">
            {tasksFailed ? (
              <span className="text-text-secondary">No pudimos cargar las tareas ahora.</span>
            ) : tasks === null ? (
              <span className="text-text-secondary">Cargando…</span>
            ) : tasks.requested === 0 ? (
              <span className="text-text-secondary">Todavía no te pidió ninguna tarea.</span>
            ) : (
              <span>
                {tasks.requested} en total: {tasks.pending} pendiente{tasks.pending === 1 ? "" : "s"} y {tasks.done} hecha{tasks.done === 1 ? "" : "s"}.
              </span>
            )}
          </Row>
        </dl>
        <ActionLink asChild className="mt-6">
          <Link to={`/funds/${connection.counterpart_id}`}>Ver el perfil completo del fondo</Link>
        </ActionLink>
      </SheetContent>
    </Sheet>
  );
}
