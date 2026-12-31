import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { CaptchaChallenge } from "@/components/CaptchaChallenge";
import {
  CAPTCHA_CHECKBOX_MESSAGE,
  CAPTCHA_LOADING_MESSAGE,
  CAPTCHA_NOT_LOADED_MESSAGE,
  CAPTCHA_SLOW_AFTER_MS,
  CAPTCHA_STILL_RUNNING_MESSAGE,
} from "@/components/TurnstileWithStatus";
import { useCaptchaChallenge } from "@/hooks/useCaptchaChallenge";
import { TURNSTILE_SCRIPT_SRC, type TurnstileRenderOptions } from "@/lib/turnstile";

// Usa la carga real del script: jsdom no lo descarga, así que es justo el caso "nunca responde".

vi.mock("@/lib/captchaChallenge", async (original) => ({
  ...(await original<typeof import("@/lib/captchaChallenge")>()),
  loadCaptchaConfig: async () => ({ login: true, acceptInvite: false, siteKey: "site" }),
}));

function Harness() {
  const challenge = useCaptchaChallenge("login");
  return <CaptchaChallenge challenge={challenge} action="login" />;
}

const scripts = () => document.querySelectorAll<HTMLScriptElement>(`script[src="${TURNSTILE_SCRIPT_SRC}"]`);
const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const retry = () => screen.queryByRole("button", { name: "Reintentar verificación" });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  delete window.turnstile;
});

describe("CaptchaChallenge: qué pasa mientras no hay token", () => {
  it("script colgado: avisa a los 10 s y reintentar crea un script nuevo", async () => {
    render(<Harness />);
    await flush();
    expect(screen.getByText(CAPTCHA_LOADING_MESSAGE)).toBeInTheDocument();
    expect(retry()).not.toBeInTheDocument();
    const first = scripts()[0];

    await wait(CAPTCHA_SLOW_AFTER_MS);
    expect(screen.getByText(CAPTCHA_NOT_LOADED_MESSAGE)).toBeInTheDocument();
    fireEvent.click(retry()!);
    await flush();

    expect(scripts()).toHaveLength(1);
    expect(scripts()[0]).not.toBe(first);
    expect(first.isConnected).toBe(false);
  });

  it("casilla a la vista: pide marcarla, sin aviso de falla aunque pase el tiempo; con token no dice nada", async () => {
    let options: TurnstileRenderOptions | undefined;
    window.turnstile = { render: (_el, o) => ((options = o), "w1"), reset: vi.fn(), remove: vi.fn() };
    render(<Harness />);
    await flush();

    act(() => options!["before-interactive-callback"]!());
    await wait(CAPTCHA_SLOW_AFTER_MS * 3);
    expect(screen.getByText(CAPTCHA_CHECKBOX_MESSAGE)).toBeInTheDocument();
    expect(retry()).not.toBeInTheDocument();

    act(() => options!.callback("token"));
    expect(screen.queryByText(CAPTCHA_CHECKBOX_MESSAGE)).not.toBeInTheDocument();
    expect(screen.queryByText(CAPTCHA_LOADING_MESSAGE)).not.toBeInTheDocument();
  });

  it("widget en pantalla y sin token tras 10 s: no afirma que falló", async () => {
    window.turnstile = { render: () => "w1", reset: vi.fn(), remove: vi.fn() };
    render(<Harness />);
    await flush();
    await wait(CAPTCHA_SLOW_AFTER_MS);
    expect(screen.getByText(CAPTCHA_STILL_RUNNING_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(retry()).toBeInTheDocument();
  });
});
