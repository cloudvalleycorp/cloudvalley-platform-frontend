// Cloudflare Turnstile (spec mvp-planes-seats-y-cobros 6.8). El script se carga solo cuando una pantalla pide el widget (hoy solo /r),
// nunca desde index.html: el resto de la app no habla con Cloudflare. La clave del sitio la entrega el servidor (preview de register-person);
// no hay clave en el bundle ni en variables VITE_*. El token de un solo uso lo verifica el servidor con `action` "register".

export const TURNSTILE_SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const TURNSTILE_ACTION_REGISTER = "register";
export const TURNSTILE_ACTION_LOGIN = "login";
export const TURNSTILE_ACTION_ACCEPT_INVITE = "accept_invite";

export type TurnstileRenderOptions = {
  sitekey: string;
  action?: string;
  theme?: "auto" | "light" | "dark";
  callback: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: (code?: string) => boolean | void;
  "timeout-callback"?: () => void;
};

export type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let pending: Promise<TurnstileApi> | null = null;

/** Carga el script una sola vez. Si falla (bloqueador, sin red), la promesa se rechaza y el siguiente intento vuelve a cargarlo. */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === "undefined") return Promise.reject(new Error("turnstile_unavailable"));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (pending) return pending;
  pending = new Promise<TurnstileApi>((resolve, reject) => {
    const fail = () => {
      pending = null;
      document.querySelector(`script[src="${TURNSTILE_SCRIPT_SRC}"]`)?.remove();
      reject(new Error("turnstile_unavailable"));
    };
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return pending;
}
