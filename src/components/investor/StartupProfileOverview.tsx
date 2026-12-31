import { ExternalLink } from "lucide-react";
import { ActionLink, Card } from "@/components/ds";
import { StageBadge } from "@/components/StageBadge";
import { LoadError } from "@/components/LoadError";
import { businessModelLabel } from "@/lib/orgTaxonomy";
import { safeHttpUrl } from "@/lib/safeUrl";
import { periodName } from "@/lib/variation";

export type StartupProfileFields = {
  stage: string | null;
  industry: string | null;
  business_model: string | null;
  vertical: string | null;
  // `website_url` es el sitio público; `website` es el campo legado y solo se usa si falta el primero.
  website_url: string | null;
  website: string | null;
  linkedin_url: string | null;
  target_raise_usd: number | null;
  cohort_number: number | null;
  cohort_year: number | null;
};

function longDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}

function ExternalLinkText({ href, label }: { href: string; label: string }) {
  return (
    <ActionLink href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all">
      {label}
      <ExternalLink size={12} strokeWidth={1.5} aria-hidden="true" />
      <span className="sr-only">(se abre en otra pestaña)</span>
    </ActionLink>
  );
}

/**
 * Pestaña Overview de la ficha de una startup para el fondo (F.1, D96): quién es y qué compartió, con lo que
 * `get-company-profile` ya devuelve. Los campos vacíos se omiten (no se muestran como "Sin dato"); sin plan, pagador ni notas internas.
 * Nunca se rotula como "demo".
 */
export function StartupProfileOverview({
  profile,
  startupName,
  lastDataPeriod,
  lastUpdateAt,
  sharedLoading,
  noAccess = false,
  metricsFailed = false,
  updatesFailed = false,
  errorStatus = null,
  onRetry,
}: {
  profile: StartupProfileFields;
  startupName: string;
  /** Último período ("YYYY-MM") con un dato que el fondo puede ver. */
  lastDataPeriod: string | null;
  /** Fecha del último reporte que la startup le envió al fondo. */
  lastUpdateAt: string | null;
  sharedLoading: boolean;
  /** 403 en alguna lectura: la conexión ya no está activa. Nunca se dice "no compartió nada". */
  noAccess?: boolean;
  /** Falló la lectura de métricas / la de updates. Un dato que no se pudo leer no es un dato que no existe. */
  metricsFailed?: boolean;
  updatesFailed?: boolean;
  errorStatus?: number | null;
  onRetry?: () => void;
}) {
  const site = safeHttpUrl(profile.website_url) ?? safeHttpUrl(profile.website);
  const linkedin = safeHttpUrl(profile.linkedin_url);
  const model = businessModelLabel(profile.business_model);
  const target = profile.target_raise_usd != null ? `USD ${profile.target_raise_usd.toLocaleString("es-AR")}` : null;

  const rows: { label: string; value: React.ReactNode }[] = [];
  if (profile.stage) rows.push({ label: "Etapa", value: <StageBadge stage={profile.stage} /> });
  if (profile.industry) rows.push({ label: "Industria", value: profile.industry });
  if (model) rows.push({ label: "Modelo de negocio", value: model });
  if (profile.vertical) rows.push({ label: "Vertical", value: profile.vertical });
  if (site) rows.push({ label: "Sitio", value: <ExternalLinkText href={site} label={site.replace(/^https?:\/\//i, "").replace(/\/$/, "")} /> });
  if (linkedin) rows.push({ label: "LinkedIn", value: <ExternalLinkText href={linkedin} label="Perfil de LinkedIn" /> });
  if (target) rows.push({ label: "Objetivo de ronda", value: target });

  // "Perfil" cuenta los datos propios de la startup (no el objetivo de ronda ni la cohorte, que suele cargarlos otro).
  const profileFields = [profile.stage, profile.industry, model, profile.vertical, site, linkedin].filter(Boolean).length;
  const incomplete = profileFields < 3;

  const lastData = lastDataPeriod ? periodName(lastDataPeriod, new Date().getFullYear()) : null;
  const lastUpdate = longDate(lastUpdateAt);

  return (
    <div className="grid gap-4 lg:grid-cols-2 items-start">
      <Card title={`Perfil de ${startupName}`}>
        {incomplete && (
          <div className="text-base text-text-secondary">
            <p>La startup todavía no completó su perfil.</p>
            <p>Aquí verás su etapa, industria y sitio cuando los cargue.</p>
          </div>
        )}
        {rows.length > 0 && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4 text-base">
            {rows.map((r) => (
              <div key={r.label} className="min-w-0">
                <dt className="text-xs text-text-secondary">{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Card>

      <Card title="Lo que compartió">
        {sharedLoading ? (
          <p className="text-base text-text-secondary">Buscando lo último que compartió…</p>
        ) : noAccess ? (
          <p role="alert" className="text-base text-text-secondary">No tienes acceso a esta información.</p>
        ) : !lastData && !lastUpdate && (metricsFailed || updatesFailed) ? (
          <LoadError what="lo que compartió" status={errorStatus} onRetry={() => onRetry?.()} bordered={false} />
        ) : !lastData && !lastUpdate ? (
          <div className="text-base text-text-secondary">
            <p>Todavía no compartió nada.</p>
            <p>Cuando la startup comparta métricas o un update, los verás aquí y en sus pestañas.</p>
          </div>
        ) : (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4 text-base">
            <div>
              <dt className="text-xs text-text-secondary">Último dato publicado</dt>
              <dd>{lastData ?? (metricsFailed ? "No pudimos cargarlo" : "Sin datos publicados")}</dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">Último update recibido</dt>
              <dd>{lastUpdate ?? (updatesFailed ? "No pudimos cargarlo" : "Todavía no envió ningún update")}</dd>
            </div>
          </dl>
        )}
      </Card>
    </div>
  );
}
