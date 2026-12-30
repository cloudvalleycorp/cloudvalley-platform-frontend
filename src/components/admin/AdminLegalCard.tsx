import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, ScrollText } from "lucide-react";
import { Button, Checkbox } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/EmptyState";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { ReasonDialog } from "@/components/ReasonDialog";
import { SectionCard } from "@/components/SectionCard";
import { redirectToLogin } from "@/lib/navigation";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { getManagePlans, postManagePlans } from "@/lib/plans";
import type { LegalMode } from "@/lib/legal";
import { withBrand } from "@/components/brand/BrandName";

// "Textos legales" en /admin/plans (D119). Solo admin; el servidor valida modo, versiones y URL y audita con el motivo.
// Contrato: manage-plans GET entity=legal y POST set_legal_settings (docs/despliegue/contrato-aceptacion.md, sección 6).

type DocKey = "terms" | "privacy" | "dpa";
type AdminDoc = { version?: string | null; url?: string | null } | null;
export type AdminLegal = { mode: LegalMode; terms?: AdminDoc; privacy?: AdminDoc; dpa?: AdminDoc; configured?: boolean; updated_at?: string | null; counts?: LegalCounts | null };
type DocCount = { version: string; accepted: number; pending: number; by_version: Record<string, number> } | null;
/** Conteos de cuentas activas (sin personas). `dpa` cuenta solo dueños con startup o fondo. Ausente en un backend anterior. */
export type LegalCounts = { accounts: number; truncated: boolean; terms?: DocCount; dpa?: DocCount };
type DocForm = Record<DocKey, { version: string; url: string }>;

const DOC_LABEL: Record<DocKey, string> = { terms: "Términos y condiciones", privacy: "Política de privacidad", dpa: "Acuerdo de tratamiento de datos" };
const DOC_KEYS: DocKey[] = ["terms", "privacy"];
const MODE_LABEL: Record<LegalMode, string> = {
  off: "Apagado: no se muestra nada",
  published: "Publicado: enlaces sin bloqueo",
  required: "Obligatorio: pide aceptar antes de continuar",
};
export const LEGAL_CONFIRM_LABEL = "Confirmo que el texto publicado es el de CloudValley.";
const KEY = ["admin-legal-settings"] as const;

/** Cuerpo de set_legal_settings: solo viaja lo escrito (lo no enviado se conserva en el servidor). */
export function buildLegalPayload(mode: LegalMode, docs: DocForm, confirmed: boolean, reason: string): Record<string, unknown> {
  const payload: Record<string, unknown> = { action: "set_legal_settings", reason, mode };
  for (const k of DOC_KEYS) {
    const doc: Record<string, string> = {};
    if (docs[k].version.trim()) doc.version = docs[k].version.trim();
    if (docs[k].url.trim()) doc.url = docs[k].url.trim();
    if (Object.keys(doc).length) payload[k] = doc;
  }
  if (mode === "required") payload.confirm_published_text = confirmed;
  return payload;
}

export function AdminLegalCard() {
  const q = useQuery({
    queryKey: KEY,
    queryFn: async () => ((await getManagePlans({ entity: "legal" })) as { legal?: AdminLegal }).legal ?? null,
    retry: retryUnlessClientError,
  });
  const loadStatus = errorStatus(q.error);
  useEffect(() => {
    if (loadStatus === 401) redirectToLogin();
  }, [loadStatus]);
  const [editing, setEditing] = useState(false);
  const data = q.data;

  return (
    <SectionCard
      padding="sm"
      title="Textos legales"
      description="Modo de aceptación, versión y enlace de cada documento. Subir la versión de los Términos vuelve a pedir la aceptación."
      action={
        data && (
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)} aria-label="Editar los textos legales">
            <Pencil size={14} aria-hidden="true" /> Editar
          </Button>
        )
      }
    >
      {q.isLoading ? (
        <LoadingCard lines={3} />
      ) : q.isError ? (
        <LoadError what="los textos legales" status={errorStatus(q.error)} onRetry={() => void q.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : !data ? (
        <EmptyState icon={ScrollText} title="El servidor todavía no ofrece los textos legales." description="Aquí verás el modo, la versión y el enlace de cada documento. Aparecerán cuando el servidor tenga esta función." bordered={false} className="p-6" />
      ) : (
        <dl className="text-base space-y-1" data-testid="legal-values">
          <div className="flex gap-2">
            <dt className="text-text-secondary">Modo:</dt>
            <dd className="text-text">{MODE_LABEL[data.mode] ?? data.mode}</dd>
          </div>
          {DOC_KEYS.map((k) => (
            <div key={k} className="flex flex-wrap gap-x-2">
              <dt className="text-text-secondary">{DOC_LABEL[k]}:</dt>
              <dd className="text-text break-all">
                {data[k]?.version ? `versión ${data[k]?.version}` : "sin versión"}
                {data[k]?.url ? ` · ${data[k]?.url}` : ""}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {data?.counts && <Counts counts={data.counts} mode={data.mode} />}
      {editing && data && <LegalDialog current={data} onClose={() => setEditing(false)} />}
    </SectionCard>
  );
}

function Counts({ counts, mode }: { counts: LegalCounts; mode: LegalMode }) {
  return (
    <div className="mt-4 border-t border-border pt-3 text-base" data-testid="legal-counts">
      <p className="text-text">
        Cuentas activas: {counts.accounts}
        {counts.truncated ? " o más (el conteo está recortado)" : ""}
      </p>
      <ul className="mt-1 space-y-1">
        {(["terms"] as const).map((k) => {
          const c = counts[k];
          return (
            <li key={k} className="text-text-secondary">
              {DOC_LABEL[k]}:{" "}
              <span className="text-text">
                {c ? `${c.accepted} aceptaron la versión ${c.version}, ${c.pending} pendientes` : "sin versión cargada"}
              </span>
            </li>
          );
        })}
      </ul>
      {mode === "off" && <p className="mt-1 text-xs text-text-secondary">Con el modo apagado, los pendientes indican a quién se le pediría al activarlo.</p>}
    </div>
  );
}

function LegalDialog({ current, onClose }: { current: AdminLegal; onClose: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<LegalMode>(current.mode);
  const [docs, setDocs] = useState<DocForm>(() => ({
    terms: { version: current.terms?.version ?? "", url: current.terms?.url ?? "" },
    privacy: { version: current.privacy?.version ?? "", url: current.privacy?.url ?? "" },
    dpa: { version: current.dpa?.version ?? "", url: current.dpa?.url ?? "" },
  }));
  const [confirmed, setConfirmed] = useState(false);
  const termsVersionChanged = docs.terms.version.trim() !== "" && docs.terms.version.trim() !== (current.terms?.version ?? "");
  const affectedAccounts = current.counts?.accounts;

  return (
    <ReasonDialog
      size="regular"
      idPrefix="legal-settings"
      title="Textos legales"
      description="El cambio queda registrado con tu motivo."
      submitLabel="Guardar"
      onClose={onClose}
      onSubmit={async (reason) => {
        if (mode === "required" && !confirmed) return "Confirma que el texto publicado es el de CloudValley.";
        const result = await postManagePlans(buildLegalPayload(mode, docs, confirmed, reason));
        if (result.status === 401) redirectToLogin();
        if (!result.ok) return result.message;
        await qc.invalidateQueries({ queryKey: KEY });
        toast.success("Textos legales guardados.");
        onClose();
        return null;
      }}
    >
      <FormField label="Modo" htmlFor="legal-mode">
        <Select value={mode} onValueChange={(v) => setMode(v as LegalMode)}>
          <SelectTrigger id="legal-mode">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(MODE_LABEL) as LegalMode[]).map((m) => (
              <SelectItem key={m} value={m}>
                {MODE_LABEL[m]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      {DOC_KEYS.map((k) => (
        <fieldset key={k} className="space-y-2">
          <legend className="text-base font-medium text-text">{DOC_LABEL[k]}</legend>
          <FormField label={`Versión de ${DOC_LABEL[k]}`} htmlFor={`legal-${k}-version`}>
            <Input id={`legal-${k}-version`} value={docs[k].version} maxLength={40} onChange={(e) => setDocs((d) => ({ ...d, [k]: { ...d[k], version: e.target.value } }))} />
          </FormField>
          <FormField label={`Enlace de ${DOC_LABEL[k]}`} htmlFor={`legal-${k}-url`} helpText="Empieza con https y es de cloudvalley.vc.">
            <Input id={`legal-${k}-url`} type="url" value={docs[k].url} onChange={(e) => setDocs((d) => ({ ...d, [k]: { ...d[k], url: e.target.value } }))} />
          </FormField>
        </fieldset>
      ))}
      {mode === "required" && termsVersionChanged && affectedAccounts != null && (
        <p role="status" className="text-base text-text-secondary">
          Con esta versión de los Términos, {affectedAccounts === 1 ? "la cuenta activa tendrá" : `las ${affectedAccounts}${current.counts?.truncated ? " o más" : ""} cuentas activas tendrán`} que aceptar de nuevo antes de continuar.
        </p>
      )}
      {mode === "required" && (
        <Checkbox id="legal-confirm" label={withBrand(LEGAL_CONFIRM_LABEL)} checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} />
      )}
    </ReasonDialog>
  );
}
