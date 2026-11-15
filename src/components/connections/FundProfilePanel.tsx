import { Link } from "react-router-dom";
import { Landmark } from "lucide-react";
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
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm text-foreground">{children}</dd>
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
  const cohort = [connection.batch, connection.year].filter(Boolean).join(" · ");

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-3">
            <Avatar className="h-10 w-10 rounded-md shrink-0">
              {logo && <AvatarImage src={logo} alt="" />}
              <AvatarFallback className="rounded-md bg-surface"><Landmark size={16} strokeWidth={1.5} /></AvatarFallback>
            </Avatar>
            <span className="min-w-0 truncate">{connection.counterpart_name}</span>
          </SheetTitle>
          <SheetDescription>Perfil del fondo y lo que compartís con él.</SheetDescription>
        </SheetHeader>

        <dl className="mt-6 space-y-4">
          {connection.counterpart_vertical && <Row label="Tesis">{connection.counterpart_vertical}</Row>}
          {site && (
            <Row label="Sitio">
              <a href={site} target="_blank" rel="noopener noreferrer" className="text-primary-dark hover:underline break-all">
                {site.replace(/^https?:\/\//i, "").replace(/\/$/, "")}
              </a>
            </Row>
          )}
          {linkedin && (
            <Row label="LinkedIn">
              <a href={linkedin} target="_blank" rel="noopener noreferrer" className="text-primary-dark hover:underline break-all">
                Perfil de LinkedIn
              </a>
            </Row>
          )}
          {!connection.counterpart_vertical && !site && !linkedin && (
            <p className="text-sm text-muted-foreground">El fondo todavía no completó su perfil.</p>
          )}
          {since && <Row label="Conectados desde">{since}</Row>}
          {cohort && <Row label="Cohorte">{cohort}</Row>}

          <Row label="Reportes que le compartiste">
            {sharedReports === null ? (
              <span className="text-muted-foreground">Los reportes compartidos los ve el dueño de la startup.</span>
            ) : sharedReports.length === 0 ? (
              <span className="text-muted-foreground">Todavía no le compartiste ningún reporte.</span>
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
              <span className="text-muted-foreground">No pudimos cargar las tareas ahora.</span>
            ) : tasks === null ? (
              <span className="text-muted-foreground">Cargando…</span>
            ) : tasks.requested === 0 ? (
              <span className="text-muted-foreground">Todavía no te pidió ninguna tarea.</span>
            ) : (
              <span>
                {tasks.requested} en total: {tasks.pending} pendiente{tasks.pending === 1 ? "" : "s"} y {tasks.done} hecha{tasks.done === 1 ? "" : "s"}.
              </span>
            )}
          </Row>
        </dl>
        <Link to={`/funds/${connection.counterpart_id}`} className="mt-6 inline-flex min-h-11 items-center text-sm text-primary-dark hover:underline">
          Ver el perfil completo del fondo
        </Link>
      </SheetContent>
    </Sheet>
  );
}
