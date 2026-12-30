import { parseMemberPermissions } from "@/lib/memberPermissions";
import { memberPermissionsNotice } from "@/lib/membership";
import { redirectToLogin } from "@/lib/navigation";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { myFundProfileKey } from "@/lib/fundProfile";
import { Copy, Check, Building2, Pencil, RefreshCw, Link2, Rocket, Mail } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormActions } from "@/components/FormActions";
import { FormField } from "@/components/FormField";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/FormDialog";
import { OrganizationProfileView } from "@/components/profile/OrganizationProfileView";
import { LoadingCard } from "@/components/LoadingCard";
import { LoadError } from "@/components/LoadError";
import { ImageUploadField } from "@/components/ImageUploadField";
import {
  MANAGE_COMPANIES_URL,
  MANAGE_FUNDS_URL,
  handleMembershipError,
  isRenameByAdminOnly,
  RENAME_BY_ADMIN_MESSAGE,
  isProfileChangedConflict,
  entityWords,
} from "@/lib/membership";
import { useAuth } from "@/contexts/AuthContext";
import { useStartup } from "@/hooks/useStartup";
import { useImageUpload } from "@/hooks/useImageUpload";
import { API_BASE_URL } from "@/lib/apiConfig";
import { ListSelect } from "@/components/ListSelect";

const GET_MY_ORGANIZATION_URL = `${API_BASE_URL}/get-my-organization`;
const INVITE_MEMBER_BY_EMAIL_URL = `${API_BASE_URL}/invite-member-by-email`;

// Etapa y modelo de negocio los puede cambiar el dueño de la startup (D76); el fondo los ve en la ficha.
import { BUSINESS_MODELS, INDUSTRIES, VERTICALS, businessModelLabel } from "@/lib/orgTaxonomy";

const asOptions = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));

const STAGE_OPTIONS = [
  { value: "pre_seed", label: "Pre-Seed" },
  { value: "seed", label: "Seed" },
  { value: "series_a", label: "Serie A" },
] as const;

const DESCRIPTION_MAX = 1000;

type OrgInfo = {
  type: "company" | "fund";
  id: string;
  name: string;
  join_code: string;
  is_owner: boolean;
  industry: string;
  website: string;
  target_raise_usd: number | null;
  cohort_number: number | null;
  cohort_year: number | null;
  // Solo poblados de verdad para type:"fund" — get-my-organization los
  // devuelve para fondos desde el contrato confirmado por backend
  // 2026-09-19. Para type:"company" siguen viniendo de get-company-profile
  // (useStartup), estos campos quedan sin usar en ese caso.
  logo_url: string | null;
  vertical: string | null;
  linkedin_url: string | null;
  website_url: string | null;
  // D98: descripción que ve la contraparte (hasta 1000 caracteres).
  description: string | null;
  // S-D1: versión del perfil cargado; viaja como expected_updated_at en el PATCH para no pisar cambios ajenos.
  updated_at: string | null;
};

type OrganizationResponse = Partial<{
  type: "company" | "fund";
  id: string;
  company_id: string;
  fund_id: string;
  name: string;
  organization_name: string;
  company_name: string;
  fund_name: string;
  join_code: string | null;
  fund_join_code: string | null;
  company_join_code: string | null;
  code: string | null;
  invite_code: string | null;
  invitation_code: string | null;
  new_join_code: string | null;
  joinCode: string | null;
  inviteCode: string | null;
  is_owner: boolean;
  industry: string | null;
  website: string | null;
  target_raise_usd: number | null;
  cohort_number: number | null;
  cohort_year: number | null;
  logo_url: string | null;
  vertical: string | null;
  linkedin_url: string | null;
  description: string | null;
  website_url: string | null;
  updated_at: string | null;
}>;

const firstText = (...values: Array<string | null | undefined>) =>
  values.find((value) => typeof value === "string" && value.trim().length > 0) ?? "";

const getJoinCode = (raw: OrganizationResponse | null | undefined) =>
  firstText(
    raw?.join_code,
    raw?.fund_join_code,
    raw?.company_join_code,
    raw?.code,
    raw?.invite_code,
    raw?.invitation_code,
    raw?.new_join_code,
    raw?.joinCode,
    raw?.inviteCode
  );

// Solo se muestran los datos que existen. Lo que falta se completa con un único botón (dueño); al resto no se le recuerda lo vacío.
// "Sitio web" es uno solo: el público, que es el que usa el fondo (si no hay, el de la ficha vieja).
function DetailsView({
  org,
  startup,
  onComplete,
}: {
  org: OrgInfo;
  startup: { vertical?: string | null; linkedin_url?: string | null; website_url?: string | null; stage?: string | null; business_model?: string | null } | null | undefined;
  onComplete: () => void;
}) {
  const isFund = org.type === "fund";
  const rows: { label: string; value: string | null | undefined }[] = [
    { label: "Industria", value: org.industry },
    ...(isFund
      ? []
      : [
          { label: "Etapa", value: startup?.stage ? STAGE_OPTIONS.find((o) => o.value === startup.stage)?.label ?? startup.stage : null },
          { label: "Modelo de negocio", value: businessModelLabel(startup?.business_model) },
        ]),
    { label: isFund ? "Tesis de inversión" : "Vertical", value: isFund ? org.vertical : startup?.vertical },
    { label: "Sitio web", value: (isFund ? org.website_url : startup?.website_url) || org.website },
    { label: "LinkedIn", value: isFund ? org.linkedin_url : startup?.linkedin_url },
  ];
  if (!isFund) {
    rows.push({ label: "Objetivo de ronda", value: org.target_raise_usd != null ? `USD ${org.target_raise_usd.toLocaleString()}` : null });
  }
  const filled = rows.filter((r) => !!r.value);
  const hasEmpty = filled.length < rows.length;
  return (
    <div className="space-y-3">
      {filled.length > 0 && (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-base">
          {filled.map((r) => (
            <div key={r.label}>
              <dt className="text-xs text-text-secondary">{r.label}</dt>
              <dd className="text-text truncate">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {hasEmpty && org.is_owner && (
        <Button type="button" variant="outline" size="sm" className="min-h-control-touch" onClick={onComplete}>
          {isFund ? "Completar datos del fondo" : "Completar datos de la startup"}
        </Button>
      )}
    </div>
  );
}

export function MyOrganization() {
  const queryClient = useQueryClient();
  const { refreshSession, role, company_id } = useAuth();
  // Para company: logo_url/vertical/linkedin_url/website_url siguen
  // viniendo de get-company-profile (useStartup), no de get-my-organization
  // — sin cambios ahí. Para fund: esos mismos 4 campos ya vienen en
  // get-my-organization (contrato confirmado por backend 2026-09-19, ver
  // OrgInfo) — antes no existía ningún equivalente para fondos.
  const { startup, refetch: refetchStartup } = useStartup();
  const [org, setOrg] = useState<OrgInfo | null>(null);
  // Permisos reales del equipo (D70, D72): el aviso al invitar dice solo lo que está encendido.
  const [memberPerms, setMemberPerms] = useState<{ edit_values: boolean; publish: boolean } | null>(null);
  const { upload: uploadLogo, uploading: uploadingLogo } = useImageUpload(
    org?.type === "fund" ? { kind: "logo", fundId: org.id } : { kind: "logo", companyId: company_id ?? "" }
  );
  // Falla de la carga inicial: se muestra con reintento en vez de un esqueleto eterno.
  const [loadFailure, setLoadFailure] = useState<{ status: number | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  // 403 rename_by_admin_only: el nombre queda bloqueado con su explicación (no es un error de guardado).
  const [nameLockedByAdmin, setNameLockedByAdmin] = useState(false);

  const [regenerating, setRegenerating] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  const [inviteEmail, setInviteEmail] = useState("");
  const [invitingByEmail, setInvitingByEmail] = useState(false);
  const [inviteEmailNote, setInviteEmailNote] = useState<string | null>(null);
  // 30s anti-spam cooldown after each attempt — in-memory only, backend enforces
  // its own 429 regardless, this is just to stop accidental double-clicks.
  const [inviteRetryAt, setInviteRetryAt] = useState(0);
  const [, tickInviteRetry] = useState(0);

  const [editingDetails, setEditingDetails] = useState(false);
  const [industryDraft, setIndustryDraft] = useState("");
  const [websiteDraft, setWebsiteDraft] = useState("");
  const [targetDraft, setTargetDraft] = useState("");
  const [verticalDraft, setVerticalDraft] = useState("");
  const [linkedinDraft, setLinkedinDraft] = useState("");
  const [websiteUrlDraft, setWebsiteUrlDraft] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [stageDraft, setStageDraft] = useState("");
  const [modelDraft, setModelDraft] = useState("");
  // S-D1: el servidor rechazó el guardado porque el perfil cambió desde que se cargó. El borrador se conserva.
  const [profileConflict, setProfileConflict] = useState(false);
  useEffect(() => {
    if (editingDetails) return;
    setStageDraft(startup?.stage ?? "");
    setModelDraft(startup?.business_model ?? "");
  }, [startup, editingDetails]);

  useEffect(() => {
    // Mientras se edita no se pisa el borrador (por ejemplo, al refrescar la versión tras subir un logo).
    if (editingDetails) return;
    if (org?.type === "fund") {
      setVerticalDraft(org.vertical ?? "");
      setLinkedinDraft(org.linkedin_url ?? "");
      setWebsiteUrlDraft(org.website_url ?? "");
    } else {
      setVerticalDraft(startup?.vertical ?? "");
      setLinkedinDraft(startup?.linkedin_url ?? "");
      setWebsiteUrlDraft(startup?.website_url ?? "");
    }
  }, [startup, org, editingDetails]);

  const handleLogoSelect = async (file: File) => {
    const ok = await uploadLogo(file);
    if (!ok) return;
    // Subir el logo cambia el updated_at del perfil: se refresca la versión sin tocar el borrador.
    await load({ keepDrafts: true });
    if (org?.type !== "fund") refetchStartup();
  };

  // keepDrafts: solo actualiza los datos cargados (versión, código, logo) sin pisar lo que se está editando.
  const load = async ({ keepDrafts = false }: { keepDrafts?: boolean } = {}) => {
    try {
      const res = await fetch(GET_MY_ORGANIZATION_URL, { credentials: "include" });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        setLoadFailure({ status: res.status });
        return;
      }
      setLoadFailure(null);
      const raw = (await res.json()) as OrganizationResponse;
      // Tolerar distintas variantes de nombres de campos entre company/fund.
      const normalized: OrgInfo = {
        type: raw.type ?? (raw.fund_id ? "fund" : "company"),
        id: firstText(raw.id, raw.company_id, raw.fund_id),
        name: firstText(raw.name, raw.organization_name, raw.company_name, raw.fund_name),
        join_code: getJoinCode(raw),
        is_owner: !!raw.is_owner,
        industry: raw.industry ?? "",
        website: raw.website ?? "",
        target_raise_usd: raw.target_raise_usd ?? null,
        cohort_number: raw.cohort_number ?? null,
        cohort_year: raw.cohort_year ?? null,
        logo_url: raw.logo_url ?? null,
        vertical: raw.vertical ?? null,
        linkedin_url: raw.linkedin_url ?? null,
        website_url: raw.website_url ?? null,
        description: typeof raw.description === "string" ? raw.description : null,
        updated_at: typeof raw.updated_at === "string" && raw.updated_at ? raw.updated_at : null,
      };
      setOrg(normalized);
      setMemberPerms(parseMemberPermissions(raw));
      if (keepDrafts) return;
      setNameDraft(normalized.name);
      setIndustryDraft(normalized.industry);
      setWebsiteDraft(normalized.website);
      setTargetDraft(normalized.target_raise_usd?.toString() ?? "");
      setDescriptionDraft(normalized.description ?? "");
    } catch {
      setLoadFailure({ status: null });
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (inviteRetryAt <= Date.now()) return;
    const id = setInterval(() => tickInviteRetry((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [inviteRetryAt]);

  if (!org && loadFailure) {
    return (
      <LoadError
        what={role === "user" ? "tu startup" : "tu organización"}
        status={loadFailure.status}
        onRetry={() => {
          setLoadFailure(null);
          void load();
        }}
      />
    );
  }
  if (!org) return <LoadingCard lines={3} />;

  const inviteRetrySecondsLeft = Math.max(0, Math.ceil((inviteRetryAt - Date.now()) / 1000));

  const orgUrl = org.type === "company" ? MANAGE_COMPANIES_URL : MANAGE_FUNDS_URL;
  const idKey = org.type === "company" ? "company_id" : "fund_id";
  const w = entityWords(org.type === "fund");

  const copy = async () => {
    if (!org.join_code) return;
    try {
      await navigator.clipboard.writeText(org.join_code);
      setCopied(true);
      toast.success("Código copiado");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar");
    }
  };

  const copyInviteLink = async () => {
    if (!org.join_code) return;
    const url = `${window.location.origin}/onboarding?code=${encodeURIComponent(org.join_code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      toast.success("Enlace copiado");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("No se pudo copiar");
    }
  };

  const inviteByEmail = async () => {
    const next = inviteEmail.trim();
    if (!next || inviteRetrySecondsLeft > 0) return;
    setInvitingByEmail(true);
    setInviteEmailNote(null);
    try {
      const res = await fetch(INVITE_MEMBER_BY_EMAIL_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: next }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        // Texto propio según el estado: nunca el `error` crudo del servidor.
        const message =
          res.status === 429
            ? "Hiciste varias invitaciones seguidas. Espera un momento y prueba de nuevo."
            : res.status === 403
              ? "No tienes permiso para invitar. Pide acceso al dueño de tu organización."
              : res.status >= 500
                ? "No pudimos enviar la invitación. Prueba de nuevo en unos segundos."
                : "No pudimos enviar la invitación. Revisa el correo y prueba de nuevo.";
        setInviteEmailNote(message);
        // 429 means "wait before trying again" — start the same cooldown as a
        // successful send so the button doesn't just invite another 429.
        if (res.status === 429) setInviteRetryAt(Date.now() + 30_000);
        return;
      }
      const data = await res.json().catch(() => null);
      toast.success(data?.message ?? "Si los datos son válidos, se envió la invitación.");
      setInviteEmail("");
      setInviteRetryAt(Date.now() + 30_000);
    } catch {
      setInviteEmailNote("No se pudo enviar la invitación. Revisa tu conexión.");
    } finally {
      setInvitingByEmail(false);
    }
  };

  const saveName = async () => {
    const next = nameDraft.trim();
    if (!next || next === org.name) {
      setEditingName(false);
      return;
    }
    setSavingName(true);
    try {
      const res = await fetch(orgUrl, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [idKey]: org.id, name: next }),
      });
      if (await isRenameByAdminOnly(res)) {
        setNameLockedByAdmin(true);
        setEditingName(false);
        setNameDraft(org.name);
        return;
      }
      if (await handleMembershipError(res)) return;
      toast.success(`Nombre ${w.ofThe} ${w.noun} actualizado`);
      setEditingName(false);
      await load();
      await refreshSession();
    } catch {
      toast.error("No se pudo guardar el nombre. Revisa tu conexión y vuelve a intentar.");
    } finally {
      setSavingName(false);
    }
  };

  const regenerate = async () => {
    setConfirmRegenerate(false);
    setRegenerating(true);
    try {
      const res = await fetch(orgUrl, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "regenerate_code", [idKey]: org.id }),
      });
      if (await handleMembershipError(res)) return;
      const data = await res.json().catch(() => null);
      const nextCode = getJoinCode(data);
      if (!nextCode) {
        toast.error("No recibimos el código nuevo. Vuelve a intentar.");
        return;
      }
      setOrg((prev) => (prev ? { ...prev, join_code: nextCode } : prev));
      // Regenerar el código cambia el updated_at del perfil: se refresca la versión sin tocar el borrador.
      await load({ keepDrafts: true });
      toast.success(org.join_code ? "Código regenerado" : "Código generado");
    } catch {
      toast.error("No se pudo regenerar el código. Revisa tu conexión y vuelve a intentar.");
    } finally {
      setRegenerating(false);
    }
  };

  const reloadAfterConflict = async () => {
    setProfileConflict(false);
    setEditingDetails(false);
    await load();
    if (org.type === "company") refetchStartup();
  };

  const saveDetails = async () => {
    setSavingDetails(true);
    setProfileConflict(false);
    try {
      const res = await fetch(orgUrl, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          [idKey]: org.id,
          name: org.name,
          industry: industryDraft.trim() || null,
          website: websiteDraft.trim() || null,
          target_raise_usd: targetDraft ? Number(targetDraft) : null,
          // Contrato confirmado por backend 2026-09-19: manage-funds ahora
          // acepta estos 3 campos igual que manage-companies ya hacía — se
          // mandan siempre, no solo para company.
          vertical: verticalDraft.trim() || null,
          linkedin_url: linkedinDraft.trim() || null,
          website_url: websiteUrlDraft.trim() || null,
          // Solo la startup: etapa y modelo de negocio no admiten vacío en el servidor, así que solo viajan si tienen valor.
          // La descripción solo viaja si cambió ("" la borra).
          ...(descriptionDraft.trim() !== (org.description ?? "").trim() ? { description: descriptionDraft.trim() } : {}),
          ...(org.type === "company" && stageDraft ? { stage: stageDraft } : {}),
          ...(org.type === "company" && modelDraft.trim() ? { business_model: modelDraft.trim() } : {}),
          // S-D1: precondición contra pisado. Sin versión conocida (perfil heredado sin updated_at) no se manda.
          ...(org.updated_at ? { expected_updated_at: org.updated_at } : {}),
        }),
      });
      if (await isProfileChangedConflict(res)) {
        // No se recarga solo: eso borraría el borrador. Quien edita decide si recarga.
        setProfileConflict(true);
        return;
      }
      if (await handleMembershipError(res)) return;
      toast.success("Detalles actualizados");
      setEditingDetails(false);
      // El perfil del fondo también vive en la caché de TanStack Query (Resumen, onboarding): sin invalidar, se vería el anterior.
      if (org.type === "fund") void queryClient.invalidateQueries({ queryKey: myFundProfileKey });
      await load();
      if (org.type === "company") refetchStartup();
    } catch {
      toast.error("No se pudieron guardar los detalles. Revisa tu conexión y vuelve a intentar.");
    } finally {
      setSavingDetails(false);
    }
  };

  return (
    <>
    <section className="border border-border rounded-btn p-6 bg-surface-card space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Building2 size={14} strokeWidth={1.5} className="text-text-secondary" />
          <h2 className="text-base font-medium text-text">
            {org.type === "company" ? "Mi startup" : "Mi organización"}
          </h2>
        </div>

        {/* Nombre */}
        {editingName ? (
          <div className="space-y-2">
            <Input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="h-btn-md"
              aria-label={org.type === "company" ? "Nombre de la startup" : "Nombre de la organización"}
              autoFocus
            />
            <FormActions
              onCancel={() => {
                setEditingName(false);
                setNameDraft(org.name);
              }}
              onSubmit={saveName}
              busy={savingName}
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-lg font-medium tracking-heading flex-1 min-w-0 truncate">
              {org.name}
            </div>
            {org.is_owner && nameLockedByAdmin && (
              <p className="basis-full text-xs text-text-secondary" data-testid="name-locked">
                {RENAME_BY_ADMIN_MESSAGE}
              </p>
            )}
            {org.is_owner && !nameLockedByAdmin && (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="inline-flex min-h-6 items-center gap-2 text-xs text-text-secondary hover:text-text"
                title="Editar nombre"
                aria-label="Editar nombre"
              >
                <Pencil size={12} strokeWidth={1.5} />
                Editar
              </button>
            )}
          </div>
        )}

        {/* Código de invitación */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {org.join_code ? (
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-btn border border-border bg-surface-sidebar font-mono text-base tracking-code hover:border-border-strong transition-all focus-visible:outline-none focus-visible:shadow-focus "
              title="Copiar código"
              aria-label={`Copiar código ${org.join_code}`}
            >
              <span>{org.join_code}</span>
              {copied ? (
                <Check size={14} strokeWidth={1.5} className="text-text" />
              ) : (
                <Copy size={14} strokeWidth={1.5} className="text-text-secondary" />
              )}
            </button>
          ) : (
            <span className="inline-flex items-center px-3 py-2 rounded-btn border border-border bg-surface-sidebar text-xs text-text-secondary">
              Código no disponible
            </span>
          )}
          {org.is_owner && (
            <button
              type="button"
              onClick={() => setConfirmRegenerate(true)}
              disabled={regenerating}
              className="inline-flex min-h-6 items-center gap-2 text-xs text-text-secondary hover:text-text disabled:opacity-50"
              title={org.join_code ? "Regenerar código" : "Generar código"}
            >
              <RefreshCw size={12} strokeWidth={1.5} />
              {regenerating ? "Generando…" : org.join_code ? "Regenerar" : "Generar"}
            </button>
          )}
        </div>
        {org.join_code && (
          <div className="mt-3">
            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex min-h-6 items-center gap-2 text-xs text-text-secondary hover:text-text"
            >
              {copiedLink ? (
                <Check size={12} strokeWidth={1.5} />
              ) : (
                <Link2 size={12} strokeWidth={1.5} />
              )}
              {copiedLink ? "Enlace copiado" : "Compartir enlace de invitación"}
            </button>
          </div>
        )}
        <p className="text-xs text-text-secondary mt-3">
          Comparte este código con las personas de tu equipo para que puedan unirse.
        </p>
        {org.type === "company" && org.is_owner && memberPerms && (
          <p className="text-xs text-text-secondary mt-2">{memberPermissionsNotice(memberPerms)}</p>
        )}

        {org.is_owner && (
          <div className="mt-4 pt-4 border-t border-border">
            <p className="text-base text-text-secondary mb-2">O invita directamente por correo:</p>
            <div className="flex flex-wrap gap-2">
              <Input
                type="email"
                placeholder="email@ejemplo.com"
                aria-label="Correo de la persona a invitar"
                value={inviteEmail}
                onChange={(e) => {
                  setInviteEmail(e.target.value);
                  setInviteEmailNote(null);
                }}
                className="h-btn-md flex-1 min-w-field-lg"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={inviteByEmail}
                disabled={invitingByEmail || !inviteEmail.trim() || inviteRetrySecondsLeft > 0}
              >
                <Mail size={12} strokeWidth={1.5} className="mr-2" />
                {invitingByEmail
                  ? "Enviando…"
                  : inviteRetrySecondsLeft > 0
                    ? `Espera ${inviteRetrySecondsLeft}s`
                    : "Invitar por correo"}
              </Button>
            </div>
            {inviteEmailNote && (
              <p className="text-xs text-danger mt-2" aria-live="polite">{inviteEmailNote}</p>
            )}
          </div>
        )}
      </div>

      {/* Detalles (startup o fondo) — paridad agregada 2026-09-19: antes
          esta sección completa (logo incluido) era exclusiva de startups,
          un fondo solo podía editar nombre y código de invitación. */}
      {(org.type === "company" || org.type === "fund") && (
        <div className="border-t border-border pt-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Rocket size={14} strokeWidth={1.5} className="text-text-secondary" />
              <h3 className="text-base font-medium text-text">
                {org.type === "company" ? "Detalles de la startup" : "Detalles del fondo"}
              </h3>
            </div>
            {!editingDetails && org.is_owner && (
              <button
                type="button"
                onClick={() => setEditingDetails(true)}
                aria-label={org.type === "company" ? "Editar detalles de la startup" : "Editar detalles del fondo"}
                className="inline-flex min-h-control-touch items-center gap-2 text-xs text-text-secondary hover:text-text"
              >
                <Pencil size={12} strokeWidth={1.5} />
                Editar
              </button>
            )}
          </div>

          <div className="mb-4">
            <ImageUploadField
              imageUrl={(org.type === "company" ? startup?.logo_url : org.logo_url) ?? null}
              fallback={org.name.trim().slice(0, 2).toUpperCase()}
              shape="square"
              size={56}
              uploading={uploadingLogo}
              onSelect={handleLogoSelect}
              hint="PNG, JPG o WEBP, hasta 5MB."
            />
          </div>

          {editingDetails ? (
            <div className="space-y-3">
              <FormField
                label="Descripción"
                htmlFor="org-description"
                helpText={
                  org.type === "company"
                    ? "La ven todos los fondos con los que esté conectada la startup."
                    : "La ven todas las startups con las que esté conectado el fondo."
                }
              >
                <Textarea
                  id="org-description"
                  rows={5}
                  maxLength={DESCRIPTION_MAX}
                  value={descriptionDraft}
                  onChange={(e) => setDescriptionDraft(e.target.value)}
                  placeholder={org.type === "company" ? "Describe a qué se dedica la startup." : "Describe la tesis y el enfoque del fondo."}
                  aria-describedby="org-description-count"
                />
                <p id="org-description-count" className={`text-xs ${descriptionDraft.length >= DESCRIPTION_MAX ? "text-danger" : "text-text-secondary"}`} aria-live="polite">
                  {descriptionDraft.length} de {DESCRIPTION_MAX} caracteres
                </p>
              </FormField>
              <Button type="button" variant="outline" size="sm" className="min-h-control-touch" onClick={() => setPreviewOpen(true)}>
                {org.type === "company" ? "Ver cómo lo ve un fondo" : "Ver cómo lo ve una startup"}
              </Button>
              <FormField label="Industria" htmlFor="org-industry">
                {org.type === "company" ? (
                  <ListSelect id="org-industry" value={industryDraft} onChange={setIndustryDraft} options={asOptions(INDUSTRIES)} placeholder="Elegir industria" />
                ) : (
                  <Input id="org-industry" value={industryDraft} onChange={(e) => setIndustryDraft(e.target.value)} className="h-btn-md" />
                )}
              </FormField>
              <FormField label={org.type === "fund" ? "Tesis de inversión" : "Vertical"} htmlFor="org-vertical">
                {org.type === "company" ? (
                  <ListSelect id="org-vertical" value={verticalDraft} onChange={setVerticalDraft} options={asOptions(VERTICALS)} placeholder="Elegir vertical" />
                ) : (
                  <Input
                    id="org-vertical"
                    placeholder="Ej: Seed · B2B SaaS Latam"
                    value={verticalDraft}
                    onChange={(e) => setVerticalDraft(e.target.value)}
                    className="h-btn-md"
                  />
                )}
              </FormField>
              <FormField label="Sitio web" htmlFor="org-website">
                <Input
                  id="org-website"
                  type="url"
                  placeholder="https://"
                  value={websiteDraft}
                  onChange={(e) => setWebsiteDraft(e.target.value)}
                  className="h-btn-md"
                />
              </FormField>
              <FormField label="Sitio web público" htmlFor="org-website-url">
                <Input
                  id="org-website-url"
                  type="url"
                  placeholder="https://tuempresa.com"
                  value={websiteUrlDraft}
                  onChange={(e) => setWebsiteUrlDraft(e.target.value)}
                  className="h-btn-md"
                />
              </FormField>
              <FormField label="LinkedIn" htmlFor="org-linkedin">
                <Input
                  id="org-linkedin"
                  placeholder="linkedin.com/company/tu-startup"
                  value={linkedinDraft}
                  onChange={(e) => setLinkedinDraft(e.target.value)}
                  className="h-btn-md"
                />
              </FormField>
              {org.type === "company" && (
                <FormField label="Etapa" htmlFor="org-stage">
                  <Select value={stageDraft} onValueChange={setStageDraft}>
                    <SelectTrigger id="org-stage" className="h-control-touch">
                      <SelectValue placeholder="Elegir etapa" />
                    </SelectTrigger>
                    <SelectContent>
                      {STAGE_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
              )}
              {org.type === "company" && (
                <FormField label="Modelo de negocio" htmlFor="org-business-model" helpText="Los fondos conectados lo ven en la ficha de la startup.">
                  <ListSelect id="org-business-model" value={modelDraft} onChange={setModelDraft} options={BUSINESS_MODELS} placeholder="Elegir modelo" />
                </FormField>
              )}
              {org.type === "company" && (
              <FormField label="Objetivo de ronda (USD)" htmlFor="org-target-raise">
                <Input
                  id="org-target-raise"
                  type="number"
                  value={targetDraft}
                  onChange={(e) => setTargetDraft(e.target.value)}
                  className="h-btn-md"
                />
              </FormField>
              )}
              {profileConflict && (
                <div role="alert" className="rounded-btn border border-border bg-surface-sidebar p-3 space-y-2">
                  <p className="text-base text-text">
                    El perfil cambió desde que se abrió esta edición. Los cambios no se guardaron y siguen en el formulario.
                  </p>
                  <Button type="button" variant="outline" size="sm" className="min-h-control-touch" onClick={() => void reloadAfterConflict()}>
                    <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
                    Recargar los datos actuales
                  </Button>
                </div>
              )}
              <FormActions
                onCancel={() => {
                  setProfileConflict(false);
                  setEditingDetails(false);
                  setIndustryDraft(org.industry);
                  setStageDraft(startup?.stage ?? "");
                  setModelDraft(startup?.business_model ?? "");
                  setDescriptionDraft(org.description ?? "");
                  setWebsiteDraft(org.website);
                  setTargetDraft(org.target_raise_usd?.toString() ?? "");
                  if (org.type === "fund") {
                    setVerticalDraft(org.vertical ?? "");
                    setLinkedinDraft(org.linkedin_url ?? "");
                    setWebsiteUrlDraft(org.website_url ?? "");
                  } else {
                    setVerticalDraft(startup?.vertical ?? "");
                    setLinkedinDraft(startup?.linkedin_url ?? "");
                    setWebsiteUrlDraft(startup?.website_url ?? "");
                  }
                }}
                onSubmit={saveDetails}
                submitLabel="Guardar cambios"
                busy={savingDetails}
              />
            </div>
          ) : (
            <DetailsView org={org} startup={startup} onComplete={() => setEditingDetails(true)} />
          )}
        </div>
      )}
    </section>
    <FormDialog
      open={previewOpen}
      onOpenChange={setPreviewOpen}
      size="regular"
      title={org.type === "company" ? "Así lo ve un fondo conectado" : "Así lo ve una startup conectada"}
      description="Vista previa con lo que se está editando. Todavía no está guardado."
      footer={
        <Button type="button" variant="secondary" onClick={() => setPreviewOpen(false)}>
          Cerrar
        </Button>
      }
    >
      <OrganizationProfileView
        kind={org.type === "company" ? "company" : "fund"}
        profile={{
          name: org.name,
          logo_url: org.type === "fund" ? org.logo_url : startup?.logo_url ?? null,
          vertical: verticalDraft.trim() || null,
          description: descriptionDraft.trim() || null,
          website_url: websiteUrlDraft.trim() || null,
          linkedin_url: linkedinDraft.trim() || null,
          connected_since: null,
          industry: org.type === "company" ? industryDraft.trim() || null : null,
          stage: org.type === "company" ? stageDraft || null : null,
          business_model: org.type === "company" ? modelDraft.trim() || null : null,
          target_raise_usd: org.type === "company" && targetDraft ? Number(targetDraft) : null,
        }}
      />
      <p className="text-xs text-text-secondary">
        {org.type === "company" ? "La ven todos los fondos con los que esté conectada la startup." : "La ven todas las startups con las que esté conectado el fondo."}
      </p>
    </FormDialog>
    <ConfirmationDialog
      open={confirmRegenerate}
      onOpenChange={setConfirmRegenerate}
      title={org.join_code ? "¿Regenerar el código?" : `¿Generar un código para ${w.demonstrative} ${w.noun}?`}
      description={org.join_code ? "El código anterior deja de funcionar de inmediato, incluidos los enlaces de invitación ya compartidos." : undefined}
      confirmLabel={org.join_code ? "Regenerar" : "Generar"}
      variant={org.join_code ? "destructive" : "default"}
      busy={regenerating}
      onConfirm={regenerate}
    />
    </>
  );
}