import { ExternalLink } from "lucide-react";
import { StageBadge } from "@/components/StageBadge";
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
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-primary-dark hover:underline break-all sm:min-h-0">
      {label}
      <ExternalLink size={12} strokeWidth={1.5} aria-hidden="true" />
      <span className="sr-only">(se abre en otra pestaña)</span>
    </a>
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
}: {
  profile: StartupProfileFields;
  startupName: string;
  /** Último período ("YYYY-MM") con un dato que el fondo puede ver. */
  lastDataPeriod: string | null;
  /** Fecha del último reporte que la startup le envió al fondo. */
  lastUpdateAt: string | null;
  sharedLoading: boolean;
}) {
  const site = safeHttpUrl(profile.website_url) ?? safeHttpUrl(profile.website);
  const linkedin = safeHttpUrl(profile.linkedin_url);
  const model = profile.business_model ? profile.business_model.replace(/_/g, " ") : null;
  const cohort = profile.cohort_number != null ? `#${profile.cohort_number}${profile.cohort_year ? ` · ${profile.cohort_year}` : ""}` : null;
  const target = profile.target_raise_usd != null ? `USD ${profile.target_raise_usd.toLocaleString("es-AR")}` : null;

  const rows: { label: string; value: React.ReactNode }[] = [];
  if (profile.stage) rows.push({ label: "Etapa", value: <StageBadge stage={profile.stage} /> });
  if (profile.industry) rows.push({ label: "Industria", value: profile.industry });
  if (model) rows.push({ label: "Modelo de negocio", value: <span className="capitalize">{model}</span> });
  if (profile.vertical) rows.push({ label: "Vertical", value: profile.vertical });
  if (site) rows.push({ label: "Sitio", value: <ExternalLinkText href={site} label={site.replace(/^https?:\/\//i, "").replace(/\/$/, "")} /> });
  if (linkedin) rows.push({ label: "LinkedIn", value: <ExternalLinkText href={linkedin} label="Perfil de LinkedIn" /> });
  if (target) rows.push({ label: "Objetivo de ronda", value: target });
  if (cohort) rows.push({ label: "Cohorte", value: cohort });

  // "Perfil" cuenta los datos propios de la startup (no el objetivo de ronda ni la cohorte, que suele cargarlos otro).
  const profileFields = [profile.stage, profile.industry, model, profile.vertical, site, linkedin].filter(Boolean).length;
  const incomplete = profileFields < 3;

  const lastData = lastDataPeriod ? periodName(lastDataPeriod, new Date().getFullYear()) : null;
  const lastUpdate = longDate(lastUpdateAt);

  return (
    <div className="space-y-6">
      <section aria-labelledby="startup-profile-title">
        <h2 id="startup-profile-title" className="text-sm font-medium text-foreground mb-3">Perfil de {startupName}</h2>
        {incomplete && <p className="text-sm text-muted-foreground mb-3">La startup todavía no completó su perfil.</p>}
        {rows.length > 0 && (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4 text-sm">
            {rows.map((r) => (
              <div key={r.label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{r.label}</dt>
                <dd className="text-foreground">{r.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section aria-labelledby="startup-shared-title">
        <h2 id="startup-shared-title" className="text-sm font-medium text-foreground mb-3">Lo que compartió</h2>
        {sharedLoading ? (
          <p className="text-sm text-muted-foreground">Buscando lo último que compartió…</p>
        ) : !lastData && !lastUpdate ? (
          <p className="text-sm text-muted-foreground">Todavía no compartió nada.</p>
        ) : (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Último dato publicado</dt>
              <dd className="text-foreground">{lastData ?? "Sin datos publicados"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Último update recibido</dt>
              <dd className="text-foreground">{lastUpdate ?? "Todavía no envió ningún update"}</dd>
            </div>
          </dl>
        )}
      </section>
    </div>
  );
}
