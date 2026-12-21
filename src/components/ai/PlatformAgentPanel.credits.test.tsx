import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PlatformAgentPanel } from "@/components/ai/PlatformAgentPanel";
import { assistantState } from "@/lib/assistantAvailability";

const usage = vi.hoisted(() => ({ data: undefined as unknown, role: "user", isOwner: true, invalidate: vi.fn() }));
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ ...usage, refetch: () => {} }) }));

const UI = { selectedMetricId: null, selectedCategoryId: null, selectedReportId: null, currentPeriodId: null };
const renderPanel = () =>
  render(
    <MemoryRouter>
      <PlatformAgentPanel open onOpenChange={() => {}} companyId="c1" surface="investor_overview" uiContext={UI} />
    </MemoryRouter>,
  );
const set = (role: string, isOwner: boolean, credits: unknown) => {
  usage.role = role;
  usage.isOwner = isOwner;
  usage.data = credits === undefined ? undefined : { ai_credits: credits };
};
const EXHAUSTED = "Se acabaron tus consultas de este mes. Se renuevan el día 1.";

afterEach(() => {
  vi.unstubAllGlobals();
  usage.invalidate.mockClear();
});

describe("Asistente: bloque sin caja cuando no hay consultas (D191)", () => {
  it("fondo, tope en 0 o gastado: texto único, botón Escribir al equipo con mailto y sin caja ni Reintentar", () => {
    for (const credits of [{ state: "exhausted", limit: 0, used: 0 }, { state: "exhausted", limit: 10, used: 10 }]) {
      set("investor", true, credits);
      const { unmount } = renderPanel();
      expect(screen.getByTestId("ai-credits-block")).toHaveTextContent(EXHAUSTED);
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Escribir al equipo" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc\?subject=/);
      unmount();
    }
  });

  it("fondo miembro ve lo mismo que el dueño, y sin definición cargada el texto existente del fondo", () => {
    set("investor", false, { state: "not_configured" });
    renderPanel();
    expect(screen.getByTestId("ai-credits-block")).toHaveTextContent("El Asistente no está disponible para tu fondo por ahora.");
    expect(screen.getByRole("link", { name: "Escribir al equipo" })).toBeInTheDocument();
  });

  it("startup (dueño o miembro) con tope en 0, agotado o sin definir: caja normal como antes (D191 es solo del fondo)", () => {
    for (const [isOwner, credits] of [
      [true, { state: "exhausted", limit: 0, used: 0 }],
      [false, { state: "exhausted", limit: 10, used: 10 }],
      [true, { state: "not_configured" }],
    ] as const) {
      set("user", isOwner, credits);
      const { unmount } = renderPanel();
      expect(screen.getByRole("textbox", { name: "Escribe tu pedido…" })).toBeInTheDocument();
      expect(screen.queryByTestId("ai-credits-block")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("bloqueado: el encabezado no invita a preguntar y el foco pasa al bloque al aparecer", () => {
    set("investor", true, { state: "ok", limit: 10, used: 1 });
    const { rerender } = renderPanel();
    expect(screen.getByText(/Cuéntame qué necesitas saber/)).toBeInTheDocument();
    set("investor", true, { state: "exhausted", limit: 10, used: 10 });
    rerender(
      <MemoryRouter>
        <PlatformAgentPanel open onOpenChange={() => {}} companyId="c1" surface="investor_overview" uiContext={UI} />
      </MemoryRouter>,
    );
    expect(screen.queryByText(/Cuéntame qué necesitas saber/)).not.toBeInTheDocument();
    expect(screen.getByTestId("ai-credits-block")).toHaveFocus();
  });

  it("mientras carga el plan, si falla o es admin: caja normal (decide el servidor)", () => {
    set("user", true, undefined);
    const { unmount } = renderPanel();
    expect(screen.getByRole("textbox", { name: "Escribe tu pedido…" })).toBeInTheDocument();
    expect(screen.queryByTestId("ai-credits-block")).not.toBeInTheDocument();
    unmount();
    set("admin", false, undefined);
    renderPanel();
    expect(screen.getByRole("textbox", { name: "Escribe tu pedido…" })).toBeInTheDocument();
  });

  it("con cupo ok queda la caja", () => {
    set("investor", true, { state: "ok", limit: 10, used: 1 });
    renderPanel();
    expect(screen.getByRole("textbox", { name: "Escribe tu pedido…" })).toBeInTheDocument();
  });

  it("al abrir vuelve a pedir el plan", () => {
    set("investor", true, { state: "ok", limit: 10, used: 1 });
    renderPanel();
    expect(usage.invalidate).toHaveBeenCalled();
  });

  it("un código de créditos en un envío no ofrece Reintentar y vuelve a pedir el plan", async () => {
    set("investor", true, { state: "ok", limit: 10, used: 1 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "credits_exhausted" }), { status: 403 })));
    renderPanel();
    usage.invalidate.mockClear();
    fireEvent.change(screen.getByRole("textbox", { name: "Escribe tu pedido…" }), { target: { value: "hola" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    // Sin AuthContext en la prueba el rol del envío es "owner": el texto exacto por rol se prueba en aiCreditsErrors.
    expect(await screen.findByText(/Ya usaste tus consultas de IA de este mes/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    await waitFor(() => expect(usage.invalidate).toHaveBeenCalled());
  });
});

describe("assistantState: tope en 0 solo para el fondo (D191)", () => {
  it("agotado con limit 0 no está disponible; con limit mayor a 0 sigue con el medidor", () => {
    expect(assistantState({ state: "exhausted", limit: 0, used: 0 }, "fund")).toBe("unavailable");
    expect(assistantState({ state: "exhausted", limit: 0, used: 0 })).toBe("available");
    expect(assistantState({ state: "exhausted", limit: 10, used: 10 }, "fund")).toBe("available");
    expect(assistantState({ state: "not_configured" })).toBe("unavailable");
  });
});
