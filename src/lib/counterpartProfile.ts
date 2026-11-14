import { useQuery } from "@tanstack/react-query";
import { API_BASE_URL } from "@/lib/apiConfig";
import { redirectToLogin } from "@/lib/navigation";

// D98 fase 1: perfil de la organización contraparte (la startup ve un fondo; el fondo ve una startup).
// Contrato de diseño: docs/despliegue/mvp-perfil-completo.md sección 2 (`get-counterpart-profile`). El equipo (`team`) queda
// para el paso 2 y este módulo no lo lee.

export const GET_COUNTERPART_PROFILE_URL = `${API_BASE_URL}/get-counterpart-profile`;

export type CounterpartProfile = {
  name: string;
  logo_url: string | null;
  vertical: string | null;
  description: string | null;
  website_url: string | null;
  linkedin_url: string | null;
  connected_since: string | null;
  // Solo cuando la contraparte es una startup.
  industry?: string | null;
  stage?: string | null;
  business_model?: string | null;
  target_raise_usd?: number | null;
  cohort_number?: number | null;
  cohort_year?: number | null;
};

export type CounterpartProfileResponse = { counterpart_type: "fund" | "company"; profile: CounterpartProfile };

export type ProfileFailureKind =
  | "unavailable" // 404 con code "profile_unavailable": la conexión ya no está activa (o no existe), sin decir cuál
  | "rate_limited" // 429
  | "offline" // sin red
  | "forbidden" // 403: la cuenta no pertenece a una organización
  | "service"; // 5xx, 404 sin ese código, respuesta ilegible

export class ProfileError extends Error {
  kind: ProfileFailureKind;
  status: number | null;
  constructor(kind: ProfileFailureKind, status: number | null) {
    super(kind);
    this.name = "ProfileError";
    this.kind = kind;
    this.status = status;
  }
}

export async function fetchCounterpartProfile(counterpartId: string, signal?: AbortSignal): Promise<CounterpartProfileResponse> {
  let res: Response;
  try {
    res = await fetch(`${GET_COUNTERPART_PROFILE_URL}?counterpart_id=${encodeURIComponent(counterpartId)}`, {
      credentials: "include",
      cache: "no-store",
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ProfileError(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "service", null);
  }
  if (res.status === 401) {
    redirectToLogin();
    throw new ProfileError("service", 401);
  }
  if (res.status === 403) throw new ProfileError("forbidden", 403);
  if (res.status === 429) throw new ProfileError("rate_limited", 429);
  if (res.status === 404) {
    // Solo `profile_unavailable` significa "perfil no disponible". Cualquier otro 404 (ruta caída, gateway) es un error del servicio.
    const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
    throw new ProfileError(body?.code === "profile_unavailable" ? "unavailable" : "service", 404);
  }
  if (!res.ok) throw new ProfileError("service", res.status);
  const data = (await res.json().catch(() => null)) as Partial<CounterpartProfileResponse> | null;
  if (!data?.profile || typeof data.profile !== "object") throw new ProfileError("service", res.status);
  return { counterpart_type: data.counterpart_type === "company" ? "company" : "fund", profile: data.profile as CounterpartProfile };
}

/**
 * Perfil de la contraparte. Sin caché a propósito (`staleTime: 0`, `gcTime: 0`): si la conexión se corta, la próxima lectura lo
 * detecta, y no queda ningún dato de la otra organización guardado. Se vuelve a pedir al enfocar la pestaña.
 * Un error nunca deja los datos viejos a la vista: quien consume debe mirar `isError` antes que `data`.
 */
export function useCounterpartProfile(counterpartId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ["counterpart-profile", counterpartId],
    queryFn: ({ signal }) => fetchCounterpartProfile(counterpartId as string, signal),
    enabled: enabled && !!counterpartId,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: "always",
    refetchOnMount: "always",
    refetchOnReconnect: "always",
    retry: (count, err) => {
      const kind = (err as ProfileError | undefined)?.kind;
      if (kind === "unavailable" || kind === "forbidden" || kind === "rate_limited" || kind === "offline") return false;
      return count < 1;
    },
  });
}

export function profileErrorKind(err: unknown): ProfileFailureKind {
  return err instanceof ProfileError ? err.kind : "service";
}
