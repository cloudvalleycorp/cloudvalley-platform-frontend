import type { ReactNode } from "react";
import { Button, Checkbox } from "@/components/ds";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { planContactMailto } from "@/lib/plans";
import { legalLinks, usePublicLegal, type FormLegalState, type LegalLink } from "@/lib/legal";

// Piezas legales compartidas (D119, D120 y D129): enlaces y casillas sin marcar. El detalle legal vive en los documentos enlazados.

const linkClass = "text-text underline underline-offset-2 hover:no-underline";

export function ExternalLegalLink({ link, className }: { link: LegalLink; className?: string }) {
  return (
    <a href={link.url} target="_blank" rel="noopener noreferrer" className={cn(linkClass, className)}>
      {link.label}
    </a>
  );
}

function LinkList({ links, className, contact = false }: { links: LegalLink[]; className?: string; contact?: boolean }) {
  return (
    <nav aria-label="Enlaces legales" className={cn("flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs", className)}>
      {links.map((l) => (
        <ExternalLegalLink key={l.label} link={l} className="inline-flex min-h-6 items-center text-text-secondary" />
      ))}
      {contact && (
        <a href={planContactMailto("Quiero hablar con el equipo de CloudValley")} className={cn(linkClass, "inline-flex min-h-6 items-center text-text-secondary")}>
          Contacto
        </a>
      )}
    </nav>
  );
}

/** Enlaces legales para pantallas sin sesión (o previas a ella). Con modo off no aparece nada. */
export function PublicLegalLinks({ className, contact = false }: { className?: string; contact?: boolean }) {
  const legal = usePublicLegal();
  if (legal.kind === "hidden") return contact ? <LinkList links={[]} contact className={className} /> : null;
  return <LinkList links={legalLinks(legal.kind === "active" ? legal : {})} className={className} contact={contact} />;
}

/** Enlaces legales de la app con sesión, según `legal` de get-session. */
export function SessionLegalLinks({ className }: { className?: string }) {
  const { legal } = useAuth();
  if (!legal || legal.mode === "off") return null;
  return <LinkList links={legalLinks(legal)} className={className} />;
}

/** Frase única de aceptación: el servidor guarda exactamente este texto como prueba. */
export const ACCEPT_TERMS_PRIVACY = "Acepto los términos y condiciones y la política de privacidad.";

/** La frase de aceptación con sus dos documentos como enlaces dentro del texto (pestaña nueva). Su textContent es ACCEPT_TERMS_PRIVACY. */
export function AcceptTermsLabel({ termsUrl, privacyUrl }: { termsUrl: string; privacyUrl: string }) {
  return (
    <>
      Acepto los{" "}
      <a href={termsUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
        términos y condiciones
      </a>{" "}
      y la{" "}
      <a href={privacyUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
        política de privacidad
      </a>
      .
    </>
  );
}

/** Texto de una casilla con el nombre del documento como enlace dentro de la frase ("Acepto los términos y condiciones."). Sin coincidencia, el enlace va al final. */
function LinkedLabel({ label, link }: { label: string; link?: LegalLink }) {
  if (!link) return <>{label}</>;
  const at = label.toLowerCase().indexOf(link.label.toLowerCase());
  if (at < 0) {
    return (
      <>
        {label} <ExternalLegalLink link={link} />
      </>
    );
  }
  const end = at + link.label.length;
  return (
    <>
      {label.slice(0, at)}
      <ExternalLegalLink link={{ ...link, label: label.slice(at, end) }} />
      {label.slice(end)}
    </>
  );
}

export function LegalCheck({ id, label, labelNode, checked, onChange, link, disabled, error }: { id: string; label: string; labelNode?: ReactNode; checked: boolean; onChange: (v: boolean) => void; link?: LegalLink; disabled?: boolean; error?: string }) {
  return (
    <Checkbox
      id={id}
      checked={checked}
      onCheckedChange={(v) => onChange(v === true)}
      disabled={disabled}
      label={labelNode ?? <LinkedLabel label={label} link={link} />}
      error={error ? <span role="alert">{error}</span> : undefined}
    />
  );
}

const MISSING_CHECK = "Marca esta casilla para continuar.";
export const LEGAL_LOAD_FAILED = "No pudimos cargar las condiciones que tienes que aceptar. Vuelve a intentarlo.";

/**
 * Bloque legal de un formulario sin sesión, antes del botón: casillas (solo en modo `required`) y enlaces a los documentos.
 * `informative`: formularios previos a comprobar el correo (D128). Informa y enlaza, sin casillas: acepta quien recibe el correo, al entrar.
 * El Acuerdo de tratamiento y marketing salen según `useFormLegal`. Tras un 400 `missing_required` señala cada casilla obligatoria sin marcar.
 */
export function FormLegalBlock({
  form,
  orgName,
  informative = false,
  part = "all",
}: {
  form: FormLegalState;
  orgName?: string;
  informative?: boolean;
  /** `checks`: solo casillas y errores (van antes del botón). `privacy`: solo la línea de privacidad (va debajo del botón). */
  part?: "all" | "checks" | "privacy";
}) {
  const { legal, checks, setChecks, rejected } = form;
  const required = !informative && legal.kind === "active" && legal.mode === "required";
  const loadFailed = rejected && !required && (
    <div role="alert" className="space-y-2">
      <p className="text-base text-danger">{LEGAL_LOAD_FAILED}</p>
      <Button onClick={form.reload}>
        Reintentar
      </Button>
    </div>
  );
  if (legal.kind === "hidden") return part === "privacy" ? null : loadFailed || null;
  const [terms, privacy, dpa] = legalLinks(legal.kind === "active" ? legal : {});
  const dpaLabel = legal.kind === "active" ? legal.dpa?.label : null;
  // Sin casilla (formularios previos a comprobar el correo) una sola línea informativa con ambos documentos; con casilla, los enlaces ya están en su frase.
  const privacyLine = (
    <p className="text-xs text-text-secondary text-center">
      Consulta los <ExternalLegalLink link={{ ...terms, label: "términos y condiciones" }} /> y la{" "}
      <ExternalLegalLink link={{ ...privacy, label: "política de privacidad" }} />.
    </p>
  );
  if (part === "privacy") return required ? null : <div data-testid="form-legal">{privacyLine}</div>;
  return (
    <div className="space-y-3" data-testid="form-legal">
      {required && (
        <>
          <LegalCheck
            id="form-legal-terms"
            label={ACCEPT_TERMS_PRIVACY}
            labelNode={<AcceptTermsLabel termsUrl={terms.url} privacyUrl={privacy.url} />}
            checked={checks.terms}
            onChange={(v) => setChecks({ ...checks, terms: v })}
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
      {loadFailed}
      {part === "all" && !required && privacyLine}
    </div>
  );
}
