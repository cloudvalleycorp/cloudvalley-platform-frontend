import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ds";
import { CaptchaChallenge } from "@/components/CaptchaChallenge";
import { REQUEST_MAGIC_LINK_URL, useAuth } from "@/contexts/AuthContext";
import { useCaptchaChallenge } from "@/hooks/useCaptchaChallenge";
import { readCaptchaOutcome } from "@/lib/captchaChallenge";
import { memoryText } from "@/lib/memoryText";
import { TURNSTILE_ACTION_LOGIN } from "@/lib/turnstile";
import styles from "./memory.module.css";

/**
 * Lleva el panel de reingreso a la vista y el foco a su acción. Devuelve `false` si no hay panel montado.
 * Se usa al montarse y otra vez cuando se cierra la confirmación que lo originó: Radix devuelve entonces el foco al disparador
 * (y desplaza el cuerpo hasta él), así que el panel tiene que volver a tomar scroll y foco DESPUÉS de ese cierre.
 */
export function focusReauthPanel(): boolean {
  const root = document.querySelector<HTMLElement>("[data-memory-reauth]");
  if (!root) return false;
  const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.scrollIntoView?.({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  root.querySelector<HTMLElement>("a[href], button")?.focus({ preventScroll: true });
  return true;
}

// Mismo reenvío que Login en el reingreso: 5 s más que la ventana de 60 s del servidor.
const RESEND_AFTER_MS = 65_000;

type Status = "idle" | "sending" | "sent" | "rate_limited" | "error";

export interface ReauthPanelProps {
  /** Texto del pedido. Si es función, recibe el correo de la sesión. */
  body?: string | ((email: string) => string);
  /** Destino al volver del correo. Solo la ruta: el servidor descarta un `next` con `?`, `=` o `&`. */
  next?: string;
  /** Se llama una vez que el servidor aceptó el envío del enlace. */
  onSent?: () => void;
  /** Rótulo de la acción de enviar. */
  actionLabel?: string;
  /** Texto tras enviar. Por defecto, el de Memoria. */
  sentText?: string | ((email: string) => string);
  /** Texto cuando la sesión no trae correo: el panel no envía nada. */
  noEmailText?: string;
  /** Acción secundaria que siempre se muestra (por ejemplo "Volver a {cliente}"). Sin ella y sin correo, se ofrece "Entrar de nuevo". */
  secondary?: ReactNode;
  /** Aviso bajo la acción: en Memoria, que el enlace del correo abre otra pestaña. */
  newTabHint?: string;
}

/**
 * Panel en línea de reautenticación (sección 4.3 de la spec de Permitir; 4.4 de Memoria): envía el enlace al correo de la sesión SIN
 * salir de la pantalla ni navegar a Login (con sesión abierta, Login rebota a `next` y el pedido vuelve a empezar). No cierra la sesión.
 * El correo sale siempre de `useAuth().email`, nunca de un campo. Si el servidor exige Turnstile, se muestra el desafío del login.
 * La intención no se guarda: la persona repite la acción al volver. Sin borde propio.
 * Al aparecer se desplaza a la vista y lleva el foco a su acción: es un estado de error accionable y suele montarse al final de un cuerpo con scroll.
 */
export function ReauthPanel({
  body = memoryText.reauth_body,
  next = "/settings/memoria",
  onSent,
  actionLabel = memoryText.reauth_action,
  sentText,
  noEmailText = memoryText.reauth_no_email,
  secondary,
  newTabHint,
}: ReauthPanelProps) {
  const { email, signOut } = useAuth();
  const address = email?.trim() || null;
  const [status, setStatus] = useState<Status>("idle");
  const [canResend, setCanResend] = useState(true);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const captcha = useCaptchaChallenge("login");

  useEffect(() => {
    focusReauthPanel();
  }, []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const send = async () => {
    if (!address || inFlight.current || !canResend) return;
    inFlight.current = true;
    setStatus("sending");
    try {
      const payload: Record<string, string> = { email: address, next: next.split(/[?#]/, 1)[0] };
      if (captcha.token) payload.turnstile_token = captcha.token;
      const res = await fetch(REQUEST_MAGIC_LINK_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!alive.current) return;
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        if (captcha.siteKey) captcha.renew();
        if (res.status === 429) setStatus("rate_limited");
        else if (captcha.absorb(readCaptchaOutcome(res.status, data))) setStatus("idle");
        else setStatus("error");
        return;
      }
      if (captcha.siteKey) captcha.renew(); // el token ya se usó
      setStatus("sent");
      setCanResend(false);
      timer.current = setTimeout(() => alive.current && setCanResend(true), RESEND_AFTER_MS);
      onSent?.();
    } catch {
      if (alive.current) setStatus("error");
    } finally {
      inFlight.current = false;
    }
  };

  const text = (value: string | ((email: string) => string), who: string) => (typeof value === "function" ? value(who) : value);
  const failure = status === "rate_limited" ? memoryText.reauth_login_rate_limited : status === "error" ? memoryText.reauth_login_error : null;
  const busy = status === "sending";
  const sentMessage = address ? text(sentText ?? memoryText.reauth_login_sent, address) : "";

  return (
    <div role="alert" className={`space-y-2 ${styles.reauthPanel}`} data-testid="memory-reauth" data-memory-reauth="">
      <p className="text-base font-medium text-text">{memoryText.reauth_title}</p>
      {address ? (
        <>
          <p className="text-base text-text-secondary">{text(body, address)}</p>
          <CaptchaChallenge challenge={captcha} action={TURNSTILE_ACTION_LOGIN} disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void send()} loading={busy} disabled={!canResend || captcha.waiting}>
              {actionLabel}
            </Button>
            {secondary}
          </div>
          {newTabHint && <p className="text-sm text-text-secondary">{newTabHint}</p>}
          {status === "sent" && <p className="text-base text-text">{sentMessage}</p>}
          {failure && <p className="text-sm text-danger">{failure}</p>}
        </>
      ) : (
        <>
          <p className="text-base text-text-secondary">{noEmailText}</p>
          {secondary ?? (
            <Button size="sm" variant="secondary" onClick={() => void signOut()}>
              {memoryText.reauth_sign_in_again}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
