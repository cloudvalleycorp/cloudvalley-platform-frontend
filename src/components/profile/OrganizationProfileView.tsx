import { useState } from "react";
import { Building2, ExternalLink, Landmark } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { StageBadge } from "@/components/StageBadge";
import { safeHttpUrl } from "@/lib/safeUrl";
import type { CounterpartProfile } from "@/lib/counterpartProfile";

function longDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}

const COLLAPSE_OVER_CHARS = 280;

/** Descripción de la organización. Solo texto (React lo escapa; nunca HTML), con saltos de línea y "Ver más" si es larga. */
export function DescriptionBlock({ text, emptyText }: { text: string | null | undefined; emptyText: string }) {
  const [expanded, setExpanded] = useState(false);
  const clean = typeof text === "string" ? text.trim() : "";
  if (!clean) return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  const long = clean.length > COLLAPSE_OVER_CHARS || clean.split("\n").length > 4;
  return (
    <div>
      <p
        className={`text-sm text-foreground whitespace-pre-line [overflow-wrap:anywhere] ${long && !expanded ? "line-clamp-4" : ""}`}
        data-testid="profile-description"
      >
        {clean}
      </p>
      {long && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 min-h-11 text-xs text-primary-dark hover:underline sm:min-h-0"
        >
          {expanded ? "Ver menos" : "Ver más"}
        </button>
      )}
    </div>
  );
}

function SafeLink({ href, label, ariaLabel }: { href: string; label: string; ariaLabel?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
      className="inline-flex min-h-11 items-center gap-1 text-primary-dark hover:underline break-all sm:min-h-0"
    >
      {label}
      <ExternalLink size={12} strokeWidth={1.5} aria-hidden="true" />
    </a>
  );
}

/**
 * Perfil de una organización (D98 fase 1). Lo usan la pantalla del fondo para la startup, la ficha de la startup para el fondo y la
 * vista previa del dueño, para que lo que se previsualiza sea idéntico a lo que se ve. Todo es texto; los enlaces pasan por `safeHttpUrl`.
 */
export function OrganizationProfileView({ kind, profile, className }: { kind: "fund" | "company"; profile: CounterpartProfile; className?: string }) {
  const site = safeHttpUrl(profile.website_url);
  const linkedin = safeHttpUrl(profile.linkedin_url);
  // S-D2: el logo también viene del servidor; solo se usa si es http(s).
  const logo = safeHttpUrl(profile.logo_url);
  const since = longDate(profile.connected_since);
  const isFund = kind === "fund";
  const Icon = isFund ? Landmark : Building2;
  const model = profile.business_model ? profile.business_model.replace(/_/g, " ") : null;
  const target = typeof profile.target_raise_usd === "number" ? `USD ${profile.target_raise_usd.toLocaleString("es-AR")}` : null;
  const cohort = typeof profile.cohort_number === "number" ? `#${profile.cohort_number}${profile.cohort_year ? ` · ${profile.cohort_year}` : ""}` : null;

  const rows: { label: string; value: React.ReactNode }[] = [];
  if (profile.vertical) rows.push({ label: isFund ? "Tesis" : "Vertical", value: profile.vertical });
  if (!isFund) {
    if (profile.industry) rows.push({ label: "Industria", value: profile.industry });
    if (profile.stage) rows.push({ label: "Etapa", value: <StageBadge stage={profile.stage} /> });
    if (model) rows.push({ label: "Modelo de negocio", value: <span className="capitalize">{model}</span> });
    if (target) rows.push({ label: "Objetivo de ronda", value: target });
    if (cohort) rows.push({ label: "Cohorte", value: cohort });
  }
  if (site) rows.push({ label: "Sitio", value: <SafeLink href={site} label={site.replace(/^https?:\/\//i, "").replace(/\/$/, "")} /> });
  if (linkedin) rows.push({ label: "LinkedIn", value: <SafeLink href={linkedin} label="Perfil de LinkedIn" ariaLabel={`LinkedIn de ${profile.name}`} /> });
  if (since) rows.push({ label: "Conectados desde", value: since });

  return (
    <article className={className} aria-label={`Perfil de ${profile.name}`}>
      <div className="flex items-center gap-3 min-w-0">
        <Avatar className="h-12 w-12 rounded-md shrink-0">
          {logo && <AvatarImage src={logo} alt="" />}
          <AvatarFallback className="rounded-md bg-surface">
            <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
          </AvatarFallback>
        </Avatar>
        <h2 className="text-lg font-medium tracking-tight text-foreground min-w-0 [overflow-wrap:anywhere]">{profile.name}</h2>
      </div>

      <div className="mt-5">
        <h3 className="text-xs text-muted-foreground mb-1">Descripción</h3>
        <DescriptionBlock text={profile.description} emptyText={isFund ? "El fondo todavía no cargó su descripción." : "La startup todavía no cargó su descripción."} />
      </div>

      {rows.length > 0 && (
        <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4 text-sm">
          {rows.map((r) => (
            <div key={r.label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{r.label}</dt>
              <dd className="text-foreground">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}
