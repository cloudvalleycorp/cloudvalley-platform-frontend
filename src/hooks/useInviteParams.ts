import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

// Los tokens de invitación (?invite=, ?code=, ?role=) no se quedan en la URL de /onboarding:
// se guardan en sessionStorage (sobrevive a recargar, no a cerrar la pestaña) y la URL se limpia con replace.
export const INVITE_STORAGE_KEY = "cv:invite_params";
const TTL_MS = 60 * 60 * 1000;
const NAMES = ["code", "invite", "role"] as const;

export type InviteParams = { code: string | null; invite: string | null; role: string | null };
const EMPTY: InviteParams = { code: null, invite: null, role: null };

function readStored(): InviteParams {
  try {
    const raw = sessionStorage.getItem(INVITE_STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.savedAt !== "number" || Date.now() - parsed.savedAt > TTL_MS) {
      sessionStorage.removeItem(INVITE_STORAGE_KEY);
      return EMPTY;
    }
    return { code: parsed.code ?? null, invite: parsed.invite ?? null, role: parsed.role ?? null };
  } catch {
    return EMPTY;
  }
}

function store(p: InviteParams) {
  try {
    sessionStorage.setItem(INVITE_STORAGE_KEY, JSON.stringify({ ...p, savedAt: Date.now() }));
  } catch {
    // sin sessionStorage el flujo sigue en esta carga, pero no sobrevive a una recarga
  }
}

/** Borra la invitación guardada (al terminar el flujo o descartarlo). */
export function clearInviteParams() {
  try {
    sessionStorage.removeItem(INVITE_STORAGE_KEY);
  } catch {
    // nada que borrar
  }
}

export function useInviteParams(): InviteParams {
  const [params, setParams] = useSearchParams();
  const [invite] = useState<InviteParams>(() => {
    const fromUrl: InviteParams = { code: params.get("code"), invite: params.get("invite"), role: params.get("role") };
    if (NAMES.some((n) => fromUrl[n] !== null)) {
      store(fromUrl);
      return fromUrl;
    }
    return readStored();
  });

  useEffect(() => {
    if (!NAMES.some((n) => params.has(n))) return;
    const next = new URLSearchParams(params);
    for (const n of NAMES) next.delete(n);
    setParams(next, { replace: true });
  }, [params, setParams]);

  return invite;
}
