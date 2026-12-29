import { API_BASE_URL } from "@/lib/apiConfig";
import { CLIENT_FALLBACK } from "@/lib/mcpConsentText";

// Cliente de la pantalla "Permitir" (docs/mcp/spec-pantalla-permitir.md v3.5, sección 2).
// Orden fijo: `check` (servicio de acceso) -> `consent-info` (api) -> `decide` (api) -> `complete` (servicio de acceso) -> redirección.
// `bind_token` y `ticket` viajan solo en cabecera o cuerpo, nunca en la URL, y no se guardan en ningún storage ni en la analítica.

export const MCP_CONSENT_INFO_URL = `${API_BASE_URL}/mcp-consent-info`;
export const MCP_CONSENT_DECIDE_URL = `${API_BASE_URL}/mcp-consent-decide`;

const TX_ID = /^[0-9a-f]{32}$/;
export const isTxId = (value: string | undefined): value is string => typeof value === "string" && TX_ID.test(value);

/** Esquemas propios de un cliente registrado, además de https. Vacío: hoy solo se acepta https (decisión pendiente, ver informe). */
const REGISTERED_SCHEMES: readonly string[] = [];

/** Origen del servicio de acceso, fijado por el despliegue (`VITE_MCP_ACCESS_ORIGIN`). Sin valor válido devuelve null. */
export function accessOrigin(): string | null {
  const raw = (import.meta.env.VITE_MCP_ACCESS_ORIGIN as string | undefined)?.trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** Único punto que sale de la SPA hacia el cliente de IA. Aislado para poder sustituirlo en las pruebas. */
export function navigateTo(url: string): void {
  window.location.assign(url);
}

/** Destino de la redirección: solo https o un esquema registrado. Cualquier otra cosa (javascript:, data:, etc.) se descarta. */
export function safeRedirect(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const u = new URL(value);
    if (u.protocol === "https:" || REGISTERED_SCHEMES.includes(u.protocol)) return u.toString();
  } catch {
    // no es una URL
  }
  return null;
}

/** Texto de un tercero: sin caracteres de control, de dirección ni de formato Unicode (\\p{Cf}) y acotado. Se pinta siempre como texto, nunca como HTML. */
function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\p{Cf}]/gu, "").trim().slice(0, max);
}

/** Nombre del cliente de IA; sin dato, un nombre genérico. */
export function cleanClientName(value: unknown): string {
  return cleanText(value, 60) || CLIENT_FALLBACK;
}

export type ConsentInfo = {
  clientName: string;
  orgKind: "startup" | "fondo" | null;
  orgName: string;
  isOwner: boolean;
  reauthRequired: boolean;
  limitConnections: boolean;
  connectionExpiresAt: string | null;
  replacesExisting: boolean;
};

export type CheckResult = { kind: "ok"; bindToken: string } | { kind: "link" } | { kind: "unverified" };
export type InfoResult =
  | { kind: "ok"; info: ConsentInfo }
  | { kind: "not_found" }
  | { kind: "reject"; code: string; clientName: string }
  | { kind: "unauthorized"; code: string | null }
  | { kind: "transient" };
export type DecideResult =
  | { kind: "ok"; ticket: string }
  | { kind: "not_found" }
  | { kind: "reject"; code: string; clientName: string }
  | { kind: "unauthorized"; code: string | null }
  | { kind: "transient" };
export type RedirectResult = { kind: "ok"; redirectTo: string } | { kind: "gone" } | { kind: "failed" };

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  const body = await res.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
}
const codeOf = (body: Record<string, unknown> | null): string | null => (typeof body?.code === "string" && body.code ? body.code : null);

/** 1. `GET {acceso}/authorize/check?tx=`. Solo un `no ok` explícito es "enlace"; red, 5xx y 429 son "no se pudo verificar". */
export async function checkTx(origin: string, tx: string): Promise<CheckResult> {
  try {
    const res = await fetch(`${origin}/authorize/check?tx=${encodeURIComponent(tx)}`, { credentials: "include", headers: { Accept: "application/json" } });
    if (res.status !== 200) return { kind: "unverified" };
    const body = await readJson(res);
    if (!body || typeof body.result !== "string") return { kind: "unverified" };
    if (body.result !== "ok") return { kind: "link" };
    return typeof body.bind_token === "string" && body.bind_token ? { kind: "ok", bindToken: body.bind_token } : { kind: "unverified" };
  } catch {
    return { kind: "unverified" };
  }
}

function toInfo(body: Record<string, unknown>): ConsentInfo | null {
  if (typeof body.org_name !== "string" || typeof body.is_owner !== "boolean") return null;
  const kind = body.org_kind === "startup" ? "startup" : body.org_kind === "fund" || body.org_kind === "fondo" ? "fondo" : null;
  return {
    clientName: cleanClientName(body.client_name),
    orgKind: kind,
    orgName: cleanText(body.org_name, 120),
    isOwner: body.is_owner,
    reauthRequired: body.reauth_required === true,
    limitConnections: body.limit_connections === true,
    connectionExpiresAt: typeof body.connection_expires_at === "string" ? body.connection_expires_at : null,
    replacesExisting: body.replaces_existing === true,
  };
}

/** 2. `GET {api}/mcp-consent-info?tx=` con `X-CV-Bind`. */
export async function fetchConsentInfo(tx: string, bindToken: string): Promise<InfoResult> {
  try {
    const res = await fetch(`${MCP_CONSENT_INFO_URL}?tx=${encodeURIComponent(tx)}`, {
      credentials: "include",
      headers: { Accept: "application/json", "X-CV-Bind": bindToken },
    });
    if (res.status === 404) return { kind: "not_found" };
    const body = await readJson(res);
    if (res.status === 200) {
      const info = body ? toInfo(body) : null;
      return info ? { kind: "ok", info } : { kind: "transient" };
    }
    if (res.status === 401) return { kind: "unauthorized", code: codeOf(body) };
    if (res.status === 429 || res.status >= 500) return { kind: "transient" };
    const code = codeOf(body);
    return code ? { kind: "reject", code, clientName: cleanClientName(body?.client_name) } : { kind: "transient" };
  } catch {
    return { kind: "transient" };
  }
}

/** 3. `POST {api}/mcp-consent-decide` con `{tx, decision: "allow"}` y `X-CV-Bind`. Quien llama decide si reintenta (solo tras un 401). */
export async function decideAllow(tx: string, bindToken: string): Promise<DecideResult> {
  try {
    const res = await fetch(MCP_CONSENT_DECIDE_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-CV-Bind": bindToken },
      body: JSON.stringify({ tx, decision: "allow" }),
    });
    if (res.status === 404) return { kind: "not_found" };
    const body = await readJson(res);
    if (res.status === 200) return typeof body?.ticket === "string" && body.ticket ? { kind: "ok", ticket: body.ticket } : { kind: "transient" };
    if (res.status === 401) return { kind: "unauthorized", code: codeOf(body) };
    if (res.status === 429 || res.status >= 500) return { kind: "transient" };
    const code = codeOf(body);
    return code ? { kind: "reject", code, clientName: cleanClientName(body?.client_name) } : { kind: "transient" };
  } catch {
    return { kind: "transient" };
  }
}

async function postForm(url: string, fields: Record<string, string>): Promise<RedirectResult> {
  try {
    const res = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    });
    if (res.status === 400 || res.status === 404) return { kind: "gone" };
    if (res.status !== 200) return { kind: "failed" };
    const body = await readJson(res);
    const redirectTo = safeRedirect(body?.redirect_to);
    return redirectTo ? { kind: "ok", redirectTo } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** 4. `POST {acceso}/authorize/complete` con `tx_id` y `ticket` (cuerpo, no URL). */
export const completeTx = (origin: string, tx: string, ticket: string) => postForm(`${origin}/authorize/complete`, { tx_id: tx, ticket });

/** `POST {acceso}/authorize/deny` con `tx_id`, sin ticket. Claude recibe `access_denied`. */
export const denyTx = (origin: string, tx: string) => postForm(`${origin}/authorize/deny`, { tx_id: tx });

/** Duración mostrada: `connection_expires_at` menos el reloj del cliente, en días enteros (la vigencia real empieza al canjear el código). */
export function durationDays(expiresAt: string | null, now: number = Date.now()): number | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt) - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return Math.max(1, Math.round(ms / 86_400_000));
}
