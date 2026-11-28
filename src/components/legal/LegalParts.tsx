import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { AAIP_LEGEND, PRIVACY_NOTICE, legalLinks, usePublicLegal, type FormLegalState, type LegalLink } from "@/lib/legal";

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

export function LegalCheck({ id, label, checked, onChange, link, disabled, error }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void; link?: LegalLink; disabled?: boolean; error?: string }) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} disabled={disabled} className="mt-0.5" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
      <div className="min-w-0 space-y-1">
        <Label htmlFor={id} className="block text-sm font-normal leading-snug text-foreground">
          {label}
        </Label>
        {link && <ExternalLegalLink link={{ ...link, label: `Leer: ${link.label}` }} className="text-xs" />}
        {error && (
          <p id={`${id}-error`} role="alert" className="text-xs text-destructive-dark">
            {error}
          </p>
        )}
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

const MISSING_CHECK = "Marca esta casilla para continuar.";
export const LEGAL_LOAD_FAILED = "No pudimos cargar las condiciones que tienes que aceptar. Vuelve a intentarlo.";

/**
 * Bloque legal de un formulario sin sesión, antes del botón: línea informativa de privacidad, casillas (solo en modo `required`) y leyenda AAIP.
 * El Acuerdo de tratamiento y marketing salen según `useFormLegal`. Tras un 400 `missing_required` señala cada casilla obligatoria sin marcar.
 */
export function FormLegalBlock({ form, orgName }: { form: FormLegalState; orgName?: string }) {
  const { legal, checks, setChecks, rejected } = form;
  const required = legal.kind === "active" && legal.mode === "required";
  const loadFailed = rejected && !required && (
    <div role="alert" className="space-y-2">
      <p className="text-sm text-destructive-dark">{LEGAL_LOAD_FAILED}</p>
      <Button type="button" variant="outline" className="min-h-11" onClick={form.reload}>
        Reintentar
      </Button>
    </div>
  );
  if (legal.kind === "hidden") return loadFailed || null;
  const [terms, privacy, dpa] = legalLinks(legal.kind === "active" ? legal : {});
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
            onChange={(v) => setChecks({ ...checks, terms: v })}
            link={terms}
            error={rejected && !checks.terms ? MISSING_CHECK : undefined}
          />
          {form.dpa && dpaLabel && (
            <LegalCheck
              id="form-legal-dpa"
              label={dpaLabel.replace("{org}", orgName?.trim() || "tu startup")}
              checked={checks.dpa}
              onChange={(v) => setChecks({ ...checks, dpa: v })}
              link={dpa}
              error={rejected && !checks.dpa ? MISSING_CHECK : undefined}
            />
          )}
          {/* Marketing solo con el correo verificado (invitación del fondo); en los demás se pide tras iniciar sesión. */}
          {form.marketing && legal.marketingLabel && (
            <div className="border-t border-border pt-3">
              <LegalCheck id="form-legal-marketing" label={legal.marketingLabel} checked={checks.marketing} onChange={(v) => setChecks({ ...checks, marketing: v })} />
            </div>
          )}
        </>
      )}
      {!required && <ExternalLegalLink link={terms} className="block text-xs" />}
      {loadFailed}
      <AaipLegend />
    </div>
  );
}
