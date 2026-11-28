import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { AAIP_LEGEND, PRIVACY_NOTICE, legalLinks, usePublicLegal, type LegalChecks, type LegalLink, type PublicLegal } from "@/lib/legal";

// Piezas legales compartidas (D119 y D120): enlaces, casillas sin marcar, línea informativa y leyenda AAIP.

const linkClass = "text-foreground underline underline-offset-2 hover:no-underline";

export function ExternalLegalLink({ link, className }: { link: LegalLink; className?: string }) {
  return (
    <a href={link.url} target="_blank" rel="noopener noreferrer" className={cn(linkClass, className)}>
      {link.label}
    </a>
  );
}

function LinkList({ links, className }: { links: LegalLink[]; className?: string }) {
  return (
    <nav aria-label="Enlaces legales" className={cn("flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs", className)}>
      {links.map((l) => (
        <ExternalLegalLink key={l.label} link={l} className="inline-flex min-h-[1.5rem] items-center text-muted-foreground" />
      ))}
    </nav>
  );
}

/** Enlaces legales para pantallas sin sesión (o previas a ella). Con modo off no aparece nada. */
export function PublicLegalLinks({ className }: { className?: string }) {
  const legal = usePublicLegal();
  if (legal.kind === "hidden") return null;
  return <LinkList links={legalLinks(legal.kind === "active" ? legal : {})} className={className} />;
}

/** Enlaces legales de la app con sesión, según `legal` de get-session. */
export function SessionLegalLinks({ className }: { className?: string }) {
  const { legal } = useAuth();
  if (!legal || legal.mode === "off") return null;
  return <LinkList links={legalLinks(legal)} className={className} />;
}

export function LegalCheck({ id, label, checked, onChange, link, disabled }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void; link?: LegalLink; disabled?: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} disabled={disabled} className="mt-0.5" />
      <div className="min-w-0 space-y-1">
        <Label htmlFor={id} className="block text-sm font-normal leading-snug text-foreground">
          {label}
        </Label>
        {link && <ExternalLegalLink link={{ ...link, label: `Leer: ${link.label}` }} className="text-xs" />}
      </div>
    </div>
  );
}

export function AaipLegend() {
  return (
    <p className="text-xs text-muted-foreground" data-testid="aaip-legend">
      {AAIP_LEGEND}
    </p>
  );
}

/**
 * Bloque legal de un formulario sin sesión, antes del botón: línea informativa de privacidad, casillas (solo en modo `required`) y leyenda AAIP.
 * `orgName` marca la invitación del fondo: casilla de representación y Acuerdo de tratamiento (la persona queda como dueña) y marketing.
 */
export function FormLegalBlock({ legal, checks, onChange, orgName }: { legal: PublicLegal; checks: LegalChecks; onChange: (c: LegalChecks) => void; orgName?: string }) {
  if (legal.kind === "hidden") return null;
  const links = legalLinks(legal.kind === "active" ? legal : {});
  const [terms, privacy, dpa] = links;
  const required = legal.kind === "active" && legal.mode === "required";
  const dpaLabel = legal.kind === "active" ? legal.dpa?.label : null;
  return (
    <div className="space-y-3" data-testid="form-legal">
      <p className="text-xs text-muted-foreground">
        {(legal.kind === "active" && legal.privacy.label) || PRIVACY_NOTICE} <ExternalLegalLink link={privacy} />
      </p>
      {required && (
        <>
          <LegalCheck
            id="form-legal-terms"
            label={legal.terms.label || "Acepto los Términos y condiciones."}
            checked={checks.terms}
            onChange={(v) => onChange({ ...checks, terms: v })}
            link={terms}
          />
          {orgName !== undefined && dpaLabel && (
            <LegalCheck
              id="form-legal-dpa"
              label={dpaLabel.replace("{org}", orgName.trim() || "tu startup")}
              checked={checks.dpa}
              onChange={(v) => onChange({ ...checks, dpa: v })}
              link={dpa}
            />
          )}
          {/* Marketing solo en la invitación del fondo (correo verificado por el token); en los demás se pide tras iniciar sesión. */}
          {orgName !== undefined && legal.marketingLabel && (
            <div className="border-t border-border pt-3">
              <LegalCheck id="form-legal-marketing" label={legal.marketingLabel} checked={checks.marketing} onChange={(v) => onChange({ ...checks, marketing: v })} />
            </div>
          )}
        </>
      )}
      {!required && <ExternalLegalLink link={terms} className="block text-xs" />}
      <AaipLegend />
    </div>
  );
}
