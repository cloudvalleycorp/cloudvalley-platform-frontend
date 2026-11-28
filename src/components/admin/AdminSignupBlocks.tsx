import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Pencil, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { EmptyState } from "@/components/EmptyState";
import { FormField } from "@/components/FormField";
import { LoadError } from "@/components/LoadError";
import { LoadingCard } from "@/components/LoadingCard";
import { ReasonDialog } from "@/components/ReasonDialog";
import { SectionCard } from "@/components/SectionCard";
import { FundPlanDialog } from "@/components/admin/FundPlanPanel";
import { TurnstileWidget } from "@/components/admin/TurnstileWidget";
import {
  DAILY_CAP_HELP,
  DAILY_CAP_RANGE,
  KIND_LABEL,
  ORIGIN_LABEL,
  SUGGESTED_DAILY_CAP,
  TURNSTILE_FLAG_LABEL,
  TURNSTILE_FLAG_NEEDS_VERIFICATION,
  TURNSTILE_FLAG_NOT_VERIFIED_ERROR,
  TURNSTILE_FLAG_ON_WARNING,
  TURNSTILE_SECRET_NAME,
  buildSignupSettingsPayload,
  fetchSignupOverview,
  postSignup,
  type SignupKind,
  type SignupOverview,
  type TurnstileFlag,
} from "@/lib/adminSignup";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { isPayloadError } from "@/lib/platformSettings";
import { fetchAllFundPlans, type AdminFundPlan } from "@/lib/plans";

// Bloques de registro de /admin/plans (spec mvp-planes-seats-y-cobros 5.2): contadores, apertura por tipo con tope diario, Turnstile,
// fondos nuevos sin plan, startups nuevas y personas sin organización. Solo admin; el servidor autoriza y valida cada escritura.
// Basic está liberado y sin vencimiento: aquí no hay prueba ni solo lectura.

export const SIGNUP_KEY = ["admin-signup"] as const;

export function useSignupOverview() {
  return useQuery({ queryKey: SIGNUP_KEY, queryFn: fetchSignupOverview, staleTime: 30_000, retry: retryUnlessClientError });
}

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-AR") : "Sin dato");

function Stat({ label, value, hint, testId }: { label: string; value: string; hint?: string; testId?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-3" data-testid={testId}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-medium text-foreground tabular-nums mt-1">{value}</dd>
      {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Contadores
// ---------------------------------------------------------------------------

export function SignupSummaryCard() {
  const signup = useSignupOverview();
  const funds = useQuery({ queryKey: ["admin-fund-plans-all"], queryFn: fetchAllFundPlans, staleTime: 60_000, refetchOnWindowFocus: false, retry: retryUnlessClientError });

  const fundItems = funds.data?.items ?? [];
  const withPlan = fundItems.filter((f) => !f.missing_plan).length;
  const seatsActive = fundItems.reduce((n, f) => n + (f.fund_plan?.seats_assigned_count ?? 0), 0);

  return (
    <SectionCard padding="sm" title="Resumen" description="Fondos con plan, seats activos, registros de hoy frente al tope y estado de Turnstile.">
      {signup.isLoading || funds.isLoading ? (
        <LoadingCard lines={2} />
      ) : signup.isError || !signup.data ? (
        <LoadError what="el resumen" status={errorStatus(signup.error)} onRetry={() => void signup.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : (
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {funds.isError ? (
            <Stat label="Fondos con y sin plan" value="Sin dato" hint="No pudimos leer los fondos." />
          ) : (
            <Stat label="Fondos con plan" value={String(withPlan)} hint={`${fundItems.length - withPlan} sin plan${funds.data?.truncated ? " (lista cortada en 1.000)" : ""}`} testId="stat-funds" />
          )}
          <Stat label="Seats activos" value={funds.isError ? "Sin dato" : String(seatsActive)} testId="stat-seats" />
          <Stat
            label="Startups registradas hoy"
            value={`${signup.data.signup.startup.registered_today} de ${signup.data.signup.startup.daily_cap}`}
            hint={signup.data.signup.startup.open ? "Registro abierto" : "Registro cerrado"}
            testId="stat-startups"
          />
          <Stat
            label="Fondos registrados hoy"
            value={`${signup.data.signup.fund.registered_today} de ${signup.data.signup.fund.daily_cap}`}
            hint={signup.data.signup.fund.open ? "Registro abierto" : "Registro cerrado"}
            testId="stat-fund-signups"
          />
          <Stat label="Turnstile" value={signup.data.turnstile.verified ? "Verificado" : "Sin verificar"} testId="stat-turnstile" />
          <Stat label="Canjes de enlaces con plan hoy" value={String(signup.data.plan_link_redemptions_today)} />
        </dl>
      )}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Apertura del registro por tipo
// ---------------------------------------------------------------------------

function KindSettings({ kind, data, turnstileVerified }: { kind: SignupKind; data: SignupOverview["signup"][SignupKind]; turnstileVerified: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<"open" | "closed" | "">("");
  const [cap, setCap] = useState("");

  const startEdit = () => {
    setOpen(data.open ? "open" : "closed");
    // Sin valor cargado todavía se propone el sugerido; el admin lo edita.
    setCap(String(data.configured ? data.daily_cap : SUGGESTED_DAILY_CAP[kind]));
    setEditing(true);
  };

  return (
    <div className="rounded-lg border border-border p-3 space-y-2" data-testid={`signup-${kind}`}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <h3 className="text-sm font-medium text-foreground">{KIND_LABEL[kind]}</h3>
        <Button size="sm" variant="outline" onClick={startEdit} aria-label={`Editar el registro de ${KIND_LABEL[kind].toLowerCase()}`}>
          <Pencil size={14} aria-hidden="true" /> Editar
        </Button>
      </div>
      <p className="text-sm text-foreground">
        Registro {data.open ? "abierto" : "cerrado"}. Tope diario: {data.daily_cap}
        {!data.configured && " (valor por defecto del servidor: todavía no cargaste uno)"}. Hoy: {data.registered_today}.
      </p>
      {!data.open && !turnstileVerified && <p className="text-xs text-muted-foreground">Para abrirlo, primero verifica Turnstile.</p>}
      {editing && (
        <ReasonDialog
          idPrefix={`signup-${kind}`}
          title={`Registro de ${KIND_LABEL[kind].toLowerCase()}`}
          description="El cambio queda registrado con tu motivo. Si el servidor rechaza abrirlo, te explica la causa."
          submitLabel="Guardar"
          onClose={() => setEditing(false)}
          onSubmit={async (reason) => {
            const payload = buildSignupSettingsPayload(kind, { open, dailyCap: cap }, data, reason);
            if (isPayloadError(payload)) return payload.error;
            const result = await postSignup(payload);
            if (!result.ok) return result.message;
            await qc.invalidateQueries({ queryKey: SIGNUP_KEY });
            toast.success("Ajustes de registro guardados.");
            setEditing(false);
            return null;
          }}
        >
          <FormField label="Estado" htmlFor={`signup-${kind}-state`}>
            <select
              id={`signup-${kind}-state`}
              value={open}
              onChange={(e) => setOpen(e.target.value as "open" | "closed")}
              className="block w-full h-11 rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="closed">Cerrado</option>
              <option value="open">Abierto</option>
            </select>
          </FormField>
          <FormField
            label="Tope diario"
            htmlFor={`signup-${kind}-cap`}
            helpText={`${DAILY_CAP_HELP[kind]} Sugerido: ${SUGGESTED_DAILY_CAP[kind]}. Entre ${DAILY_CAP_RANGE[0]} y ${DAILY_CAP_RANGE[1].toLocaleString("es-AR")}.`}
          >
            <Input id={`signup-${kind}-cap`} type="number" inputMode="numeric" min={DAILY_CAP_RANGE[0]} max={DAILY_CAP_RANGE[1]} step={1} value={cap} onChange={(e) => setCap(e.target.value)} className="h-11" />
          </FormField>
        </ReasonDialog>
      )}
    </div>
  );
}

export function SignupSettingsCard() {
  const q = useSignupOverview();
  return (
    <SectionCard padding="sm" title="Registro por tipo" description="Apertura del registro propio de startups y de fondos, con su tope diario. Las invitaciones y los enlaces no dependen de este interruptor.">
      {q.isLoading ? (
        <LoadingCard lines={3} />
      ) : q.isError || !q.data ? (
        <LoadError what="los ajustes de registro" status={errorStatus(q.error)} onRetry={() => void q.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <KindSettings kind="startup" data={q.data.signup.startup} turnstileVerified={q.data.turnstile.verified} />
          <KindSettings kind="fund" data={q.data.signup.fund} turnstileVerified={q.data.turnstile.verified} />
        </div>
      )}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Turnstile
// ---------------------------------------------------------------------------

export function TurnstileCard() {
  const qc = useQueryClient();
  const q = useSignupOverview();
  const [editingKey, setEditingKey] = useState(false);
  const [siteKey, setSiteKey] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [flagChange, setFlagChange] = useState<{ flag: TurnstileFlag; next: boolean } | null>(null);
  const ts = q.data?.turnstile;

  return (
    <SectionCard
      padding="sm"
      title="Turnstile"
      description="Verificación contra robots del registro y de los enlaces. Sin una verificación vigente de la clave del sitio, ningún enlace de registro funciona."
      action={
        ts && (
          <>
            <Button size="sm" variant="outline" onClick={() => { setSiteKey(ts.site_key ?? ""); setEditingKey(true); }} aria-label="Cambiar la clave del sitio de Turnstile">
              <Pencil size={14} aria-hidden="true" /> {ts.site_key ? "Cambiar clave" : "Cargar clave"}
            </Button>
            <Button size="sm" disabled={!ts.site_key} onClick={() => { setToken(null); setVerifying(true); }}>
              Verificar ahora
            </Button>
          </>
        )
      }
    >
      {q.isLoading ? (
        <LoadingCard lines={2} />
      ) : q.isError || !ts ? (
        <LoadError what="los ajustes de Turnstile" status={errorStatus(q.error)} onRetry={() => void q.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : (
        <dl className="text-sm space-y-1" data-testid="turnstile-values">
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Clave del sitio:</dt>
            <dd className="text-foreground break-all">{ts.site_key ?? "sin cargar"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Estado:</dt>
            <dd className="text-foreground">{ts.verified ? `Verificada el ${fmtDate(ts.verified_at)}` : "Sin verificar con la clave vigente"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Secreto del servidor:</dt>
            <dd className="text-foreground">
              <code>{TURNSTILE_SECRET_NAME}</code> en Secret Manager (nombre por defecto). Se carga allí, nunca en esta pantalla.
            </dd>
          </div>
        </dl>
      )}

      {ts && (
        <div className="mt-4 space-y-3 border-t border-border pt-4" data-testid="turnstile-flags">
          {(Object.keys(TURNSTILE_FLAG_LABEL) as TurnstileFlag[]).map((flag) => {
            const on = ts[flag] === true;
            // Encender exige verificación vigente; apagar siempre se permite (salida de emergencia si Cloudflare falla).
            const blocked = !on && !ts.verified;
            return (
              <div key={flag} className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <Label htmlFor={`ts-flag-${flag}`} className="text-sm font-medium text-foreground">
                    {TURNSTILE_FLAG_LABEL[flag]}
                  </Label>
                  <p id={`ts-flag-${flag}-help`} className="text-xs text-muted-foreground mt-1">
                    {on ? "Encendida." : "Apagada."} {blocked ? TURNSTILE_FLAG_NEEDS_VERIFICATION : ""}
                  </p>
                </div>
                <Switch id={`ts-flag-${flag}`} checked={on} disabled={blocked} aria-describedby={`ts-flag-${flag}-help`} onCheckedChange={() => setFlagChange({ flag, next: !on })} />
              </div>
            );
          })}
        </div>
      )}

      {flagChange && (
        <ReasonDialog
          idPrefix="turnstile-flag"
          title={`${flagChange.next ? "Encender" : "Apagar"}: ${TURNSTILE_FLAG_LABEL[flagChange.flag].toLowerCase()}`}
          description={
            flagChange.next
              ? TURNSTILE_FLAG_ON_WARNING[flagChange.flag]
              : "Apagarla deja de pedir la verificación en ese paso. Queda registrado con tu motivo."
          }
          submitLabel={flagChange.next ? "Encender" : "Apagar"}
          onClose={() => setFlagChange(null)}
          onSubmit={async (reason) => {
            const result = await postSignup({ action: "set_turnstile_flags", [flagChange.flag]: flagChange.next, reason });
            if (!result.ok) return result.code === "turnstile_not_verified" ? TURNSTILE_FLAG_NOT_VERIFIED_ERROR : result.message;
            await qc.invalidateQueries({ queryKey: SIGNUP_KEY });
            toast.success(flagChange.next ? "Verificación encendida." : "Verificación apagada.");
            setFlagChange(null);
            return null;
          }}
        />
      )}

      {editingKey && (
        <ReasonDialog
          idPrefix="turnstile-key"
          title="Clave del sitio de Turnstile"
          description="Es la clave pública del widget. Al cambiarla hay que volver a verificar. Las claves de prueba de Cloudflare no se aceptan."
          submitLabel="Guardar clave"
          onClose={() => setEditingKey(false)}
          onSubmit={async (reason) => {
            if (!siteKey.trim()) return "Escribe la clave del sitio.";
            const result = await postSignup({ action: "set_turnstile", site_key: siteKey.trim(), reason });
            if (!result.ok) return result.message;
            await qc.invalidateQueries({ queryKey: SIGNUP_KEY });
            toast.success("Clave guardada. Falta verificarla.");
            setEditingKey(false);
            return null;
          }}
        >
          <FormField label="Clave del sitio" htmlFor="turnstile-site-key">
            <Input id="turnstile-site-key" value={siteKey} onChange={(e) => setSiteKey(e.target.value)} autoComplete="off" spellCheck={false} className="h-11" />
          </FormField>
        </ReasonDialog>
      )}

      {verifying && ts?.site_key && (
        <ReasonDialog
          idPrefix="turnstile-verify"
          title="Verificar Turnstile"
          description="Resuelve el widget. El servidor valida el resultado con Cloudflare y guarda la verificación atada a la clave vigente."
          submitLabel="Verificar"
          busyLabel="Verificando…"
          onClose={() => setVerifying(false)}
          onSubmit={async (reason) => {
            if (!token) return "Resuelve primero el widget de verificación.";
            const result = await postSignup({ action: "verify_turnstile", token, reason });
            setToken(null);
            setResetSignal((n) => n + 1); // el token es de un solo uso
            if (!result.ok) return result.message;
            await qc.invalidateQueries({ queryKey: SIGNUP_KEY });
            toast.success("Turnstile verificado.");
            setVerifying(false);
            return null;
          }}
        >
          <TurnstileWidget siteKey={ts.site_key} onToken={setToken} resetSignal={resetSignal} />
        </ReasonDialog>
      )}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Fondos nuevos sin plan
// ---------------------------------------------------------------------------

export function NewFundsWithoutPlanCard() {
  const qc = useQueryClient();
  const q = useSignupOverview();
  const funds = useQuery({ queryKey: ["admin-fund-plans-all"], queryFn: fetchAllFundPlans, staleTime: 60_000, refetchOnWindowFocus: false, retry: retryUnlessClientError });
  const [loading, setLoading] = useState<AdminFundPlan | null>(null);
  const pending = (q.data?.new_funds ?? []).filter((f) => f.missing_plan);

  return (
    <SectionCard padding="sm" title="Fondos nuevos sin plan" description="Fondos que se crearon por su cuenta y todavía no tienen plan. Carga el tope de startups, los seats disponibles y la vigencia con motivo.">
      {q.isLoading ? (
        <LoadingCard lines={2} />
      ) : q.isError || !q.data ? (
        <LoadError what="los fondos nuevos" status={errorStatus(q.error)} onRetry={() => void q.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : pending.length === 0 ? (
        <EmptyState icon={Building2} title="No hay fondos nuevos esperando plan." bordered={false} className="p-6" />
      ) : (
        <div className="overflow-x-auto">
          {funds.isError && (
            <LoadError what="el plan de los fondos nuevos" status={errorStatus(funds.error)} onRetry={() => void funds.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
          )}
          <table className="w-full text-sm">
            <caption className="sr-only">Fondos nuevos sin plan</caption>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-normal">Fondo</th>
                <th scope="col" className="py-2 pr-4 font-normal">Origen</th>
                <th scope="col" className="py-2 pr-4 font-normal">Creado</th>
                <th scope="col" className="py-2 font-normal"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {pending.map((f) => (
                <tr key={f.fund_id} className="border-t border-border align-top">
                  <th scope="row" className="py-2.5 pr-4 text-left font-medium text-foreground">{f.name ?? "Sin nombre"}</th>
                  <td className="py-2.5 pr-4 text-foreground">{ORIGIN_LABEL[f.signup_origin ?? ""] ?? f.signup_origin ?? "Sin dato"}</td>
                  <td className="py-2.5 pr-4 text-foreground">{fmtDate(f.created_at)}</td>
                  <td className="py-2.5 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!funds.data}
                      onClick={() => setLoading(funds.data?.items.find((x) => x.fund_id === f.fund_id) ?? { fund_id: f.fund_id, name: f.name ?? "", is_active: true, fund_plan: null, missing_plan: true })}
                      aria-label={`Cargar el plan de ${f.name ?? "este fondo"}`}
                    >
                      Cargar plan
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {loading && (
        <FundPlanDialog
          fundId={loading.fund_id}
          fundName={loading.name}
          plan={loading.fund_plan}
          onClose={() => setLoading(null)}
          onSaved={async () => {
            setLoading(null);
            await qc.invalidateQueries({ queryKey: ["admin-fund-plans-all"] });
            await qc.invalidateQueries({ queryKey: SIGNUP_KEY });
            toast.success("Plan del fondo guardado.");
          }}
        />
      )}
    </SectionCard>
  );
}

// ---------------------------------------------------------------------------
// Startups nuevas y personas sin organización
// ---------------------------------------------------------------------------

export function NewStartupsCard() {
  const q = useSignupOverview();
  const items = q.data?.new_companies ?? [];
  return (
    <SectionCard padding="sm" title="Startups nuevas" description="Startups creadas por registro propio, por enlace o por invitación de un fondo. Es solo una lista de consulta.">
      {q.isLoading ? (
        <LoadingCard lines={2} />
      ) : q.isError || !q.data ? (
        <LoadError what="las startups nuevas" status={errorStatus(q.error)} onRetry={() => void q.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : items.length === 0 ? (
        <EmptyState icon={Building2} title="Todavía no hay startups nuevas." bordered={false} className="p-6" />
      ) : (
        <ul className="divide-y divide-border" aria-label="Startups nuevas">
          {items.map((c) => (
            <li key={c.company_id} className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm">
              <span className="font-medium text-foreground truncate">{c.name ?? "Sin nombre"}</span>
              <span className="text-xs text-muted-foreground">{ORIGIN_LABEL[c.signup_origin ?? ""] ?? c.signup_origin ?? "Sin dato"} · {fmtDate(c.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

export function PeopleWithoutOrganizationCard() {
  const q = useSignupOverview();
  const items = q.data?.people_without_organization ?? [];
  return (
    <SectionCard padding="sm" title="Personas sin organización" description="Personas que verificaron su correo por un enlace y todavía no crearon ni se unieron a una startup o fondo.">
      {q.isLoading ? (
        <LoadingCard lines={2} />
      ) : q.isError || !q.data ? (
        <LoadError what="las personas sin organización" status={errorStatus(q.error)} onRetry={() => void q.refetch()} forbiddenHint="Solo un admin puede verlo." bordered={false} className="p-4" />
      ) : items.length === 0 ? (
        <EmptyState icon={UserX} title="No hay personas esperando crear su organización." bordered={false} className="p-6" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Personas sin organización</caption>
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-normal">Correo</th>
                <th scope="col" className="py-2 pr-4 font-normal">Tipo</th>
                <th scope="col" className="py-2 pr-4 font-normal">Origen</th>
                <th scope="col" className="py-2 font-normal">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p, i) => (
                <tr key={`${p.email}-${i}`} className="border-t border-border">
                  <th scope="row" className="py-2.5 pr-4 text-left font-medium text-foreground break-all">{p.email ?? "Sin dato"}</th>
                  <td className="py-2.5 pr-4 text-foreground">{p.kind === "fund" ? "Fondo" : p.kind === "startup" ? "Startup" : "Sin dato"}</td>
                  <td className="py-2.5 pr-4 text-foreground">{ORIGIN_LABEL[p.via ?? ""] ?? p.via ?? "Sin dato"}</td>
                  <td className="py-2.5 text-foreground">{fmtDate(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}
