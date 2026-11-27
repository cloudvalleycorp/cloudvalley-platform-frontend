import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PlanAccessBanner, READ_ONLY_MEMBER_TEXT, READ_ONLY_OWNER_TEXT, READ_ONLY_EXPIRED_OWNER_TEXT, readOnlyOwnerText, trialEndingNotice } from "./PlanAccessBanner";
import { ReadOnlyNotice } from "./ReadOnlyNotice";
import { useReadOnly } from "@/hooks/useReadOnly";
import { reportServerReadOnly, resetReadOnly } from "@/lib/readOnly";
import type { MyPlan } from "@/lib/plans";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));

const base: MyPlan = { tier: "basic", sheets_ai: false, payer: "none", payer_fund_name: null, valid_until: null, state: "active", can_manage: true };
const NOW = new Date("2026-11-22T10:00:00Z");

function mockPlan(over: Partial<MyPlan>) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ plan: { ...base, ...over } }), { status: 200 })));
}
function WriteButton() {
  const ro = useReadOnly();
  return <button {...ro.writeProps}>Subir</button>;
}
const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <PlanAccessBanner />
        <ReadOnlyNotice />
        <WriteButton />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  resetReadOnly();
  auth.v = { role: "user", company_id: "c1", is_owner: true, company_name: "Maritos" };
});
afterEach(() => vi.unstubAllGlobals());

describe("trialEndingNotice", () => {
  it("avisa con fecha exacta en UTC desde 3 días antes, incluido el último día", () => {
    expect(trialEndingNotice({ ...base, valid_until: "2026-11-25" }, NOW)).toBe("Tu prueba termina el 25 de noviembre de 2026 (UTC).");
    expect(trialEndingNotice({ ...base, valid_until: "2026-11-22" }, NOW)).toContain("22 de noviembre de 2026 (UTC)");
  });
  it("no avisa con más de 3 días, ya vencida, sin fecha, con pagador ni Premium", () => {
    expect(trialEndingNotice({ ...base, valid_until: "2026-11-26" }, NOW)).toBeNull();
    expect(trialEndingNotice({ ...base, valid_until: "2026-11-21" }, NOW)).toBeNull();
    expect(trialEndingNotice({ ...base, valid_until: null }, NOW)).toBeNull();
    expect(trialEndingNotice({ ...base, payer: "startup", valid_until: "2026-11-23" }, NOW)).toBeNull();
    expect(trialEndingNotice({ ...base, tier: "premium", valid_until: "2026-11-23" }, NOW)).toBeNull();
  });
  it("no avisa si hay Basic por conexión", () => {
    expect(trialEndingNotice({ ...base, valid_until: "2026-11-23", basic_via_connection: true }, NOW)).toBeNull();
  });
  it("sin precio ni la palabra gratis", () => {
    expect(trialEndingNotice({ ...base, valid_until: "2026-11-23" }, NOW)).not.toMatch(/gratis|\$|USD/i);
  });
});

describe("PlanAccessBanner", () => {
  it("access=read_only: banner del dueño con acciones, y los botones de escritura quedan deshabilitados con explicación", async () => {
    mockPlan({ access: "read_only", read_only_reason: "plan_expired" });
    renderIt();
    expect(await screen.findByTestId("read-only-banner")).toHaveTextContent(READ_ONLY_EXPIRED_OWNER_TEXT);
    expect(screen.getByRole("link", { name: "Conectarme con un fondo" })).toHaveAttribute("href", "/conexiones");
    expect(screen.getByRole("link", { name: /Hablar con el equipo/ })).toHaveAttribute("href", expect.stringContaining("mailto:team@cloudvalley.vc"));
    const btn = screen.getByRole("button", { name: "Subir" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("title", expect.stringContaining("solo lectura"));
  });

  it("el texto sigue al motivo del servidor y nunca habla de una prueba", async () => {
    expect(readOnlyOwnerText("plan_expired")).toBe(READ_ONLY_EXPIRED_OWNER_TEXT);
    expect(readOnlyOwnerText("no_plan")).toBe(READ_ONLY_OWNER_TEXT);
    expect(readOnlyOwnerText(null)).toBe(READ_ONLY_OWNER_TEXT);
    expect(`${READ_ONLY_OWNER_TEXT} ${READ_ONLY_EXPIRED_OWNER_TEXT}`).not.toMatch(/prueba/i);
  });

  it("el miembro ve el texto para pedirle al dueño y ninguna acción", async () => {
    auth.v = { role: "user", company_id: "c1", is_owner: false };
    mockPlan({ access: "read_only" });
    renderIt();
    expect(await screen.findByTestId("read-only-banner")).toHaveTextContent(READ_ONLY_MEMBER_TEXT);
    expect(screen.queryByRole("link", { name: "Conectarme con un fondo" })).toBeNull();
  });

  it("access=active no bloquea y no muestra banner", async () => {
    mockPlan({ access: "active" });
    renderIt();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByTestId("read-only-banner")).toBeNull();
    expect(screen.getByRole("button", { name: "Subir" })).toBeEnabled();
  });

  it("sin access en la respuesta (el backend todavía no lo publica) no se inventa el solo lectura", async () => {
    mockPlan({});
    renderIt();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByTestId("read-only-banner")).toBeNull();
    expect(screen.getByRole("button", { name: "Subir" })).toBeEnabled();
  });

  it("un fondo nunca ve el banner, no pide el plan de startup y un 403 marcado no lo bloquea", () => {
    auth.v = { role: "investor", fund_id: "f1", is_owner: true };
    vi.stubGlobal("fetch", vi.fn());
    renderIt();
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByTestId("read-only-banner")).toBeNull();
    act(() => reportServerReadOnly());
    expect(screen.getByRole("button", { name: "Subir" })).toBeEnabled();
  });

  it("sin cercanía de fin de prueba no hay banner de prueba", async () => {
    mockPlan({ valid_until: "2099-01-01" });
    renderIt();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByTestId("trial-banner")).toBeNull();
  });
});

describe("ReadOnlyNotice (403 plan_read_only)", () => {
  it("abre el aviso sin cerrar sesión, deshabilita la escritura y se puede cerrar", async () => {
    mockPlan({});
    renderIt();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    act(() => reportServerReadOnly());
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Tu startup está en solo lectura");
    expect(dialog).toHaveTextContent("no se pierde");
    act(() => screen.getByRole("button", { name: "Entendido" }).click());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("read-only-banner")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Subir" })).toBeDisabled();
  });
});
