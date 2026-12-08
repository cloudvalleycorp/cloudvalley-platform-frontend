import { useQuery } from "@tanstack/react-query";
import { API_BASE_URL } from "@/lib/apiConfig";
import { HttpError, retryUnlessClientError } from "@/lib/loadError";

// Perfil del propio fondo para el onboarding del dueño (spec 6.12). Solo los campos que existen en `manage-funds` PATCH y
// `get-my-organization`: vertical, sitio web, LinkedIn, descripción y logo. No hay tesis, ticket ni etapa objetivo: no se piden.

export const GET_MY_ORGANIZATION_URL = `${API_BASE_URL}/get-my-organization`;
export const MANAGE_FUNDS_URL = `${API_BASE_URL}/manage-funds`;

export type FundProfile = {
  id: string;
  name: string;
  is_owner: boolean;
  vertical: string | null;
  website_url: string | null;
  linkedin_url: string | null;
  description: string | null;
  logo_url: string | null;
  updated_at: string | null;
};

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

export async function fetchMyFundProfile(): Promise<FundProfile> {
  const res = await fetch(GET_MY_ORGANIZATION_URL, { credentials: "include" });
  if (!res.ok) throw new HttpError(res.status);
  const raw = (await res.json()) as Record<string, unknown>;
  // Fuera de contrato (no es un fondo): no se inventa un perfil vacío.
  const id = text(raw.id) ?? text(raw.fund_id);
  if (!id || raw.type === "company") throw new HttpError(502);
  return {
    id,
    name: text(raw.name) ?? text(raw.fund_name) ?? "",
    is_owner: !!raw.is_owner,
    vertical: text(raw.vertical),
    website_url: text(raw.website_url),
    linkedin_url: text(raw.linkedin_url),
    description: text(raw.description),
    logo_url: text(raw.logo_url),
    updated_at: text(raw.updated_at),
  };
}

export const myFundProfileKey = ["my-fund-profile"] as const;

export function useMyFundProfile(enabled: boolean) {
  return useQuery({ queryKey: myFundProfileKey, queryFn: fetchMyFundProfile, enabled, retry: retryUnlessClientError });
}

/** El paso 1 del onboarding del fondo cuenta como completo con vertical y descripción (spec 6.12). */
export function isFundProfileComplete(p: Pick<FundProfile, "vertical" | "description"> | null | undefined): boolean {
  return !!p && !!p.vertical && !!p.description;
}

export type FundProfileFields = { vertical?: string; website_url?: string; linkedin_url?: string; description?: string };
export type SaveFundResult = { ok: boolean; status: number | null; message: string };

/**
 * Solo viajan los campos con valor: un campo vacío no borra lo ya guardado (el servidor rechazaría un texto vacío).
 * `fundName` es el nombre actual, sin cambios: el PATCH del dueño en `manage-funds` lo exige aunque no se renombre.
 */
export async function saveFundProfile(fundId: string, fundName: string, fields: FundProfileFields, expectedUpdatedAt: string | null): Promise<SaveFundResult> {
  const body: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) if (typeof v === "string" && v.trim()) body[k] = v.trim();
  if (Object.keys(body).length === 0) return { ok: true, status: null, message: "" };
  if (!fundName.trim()) return { ok: false, status: null, message: "No pudimos leer el nombre de tu fondo. Recarga la página e inténtalo de nuevo." };
  try {
    const res = await fetch(MANAGE_FUNDS_URL, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fund_id: fundId, name: fundName, ...body, ...(expectedUpdatedAt ? { expected_updated_at: expectedUpdatedAt } : {}) }),
    });
    if (res.ok) return { ok: true, status: res.status, message: "" };
    const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (res.status === 409) return { ok: false, status: 409, message: "El perfil del fondo cambió mientras lo editabas. Recarga la página para ver la versión actual." };
    if (res.status === 403) return { ok: false, status: 403, message: "Solo el dueño del fondo puede cambiar el perfil." };
    if (res.status === 400 && typeof data?.error === "string") return { ok: false, status: 400, message: data.error };
    return { ok: false, status: res.status, message: "No pudimos guardar el perfil. Revisa tu conexión y prueba de nuevo." };
  } catch {
    return { ok: false, status: null, message: "No pudimos conectar con CloudValley. Revisa tu conexión y prueba de nuevo." };
  }
}
