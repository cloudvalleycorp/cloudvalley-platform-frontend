import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PlatformAgentPanel } from "@/components/ai/PlatformAgentPanel";
import { surfaceExamples } from "@/lib/assistantExamples";
import type { PlatformAgentSurface } from "@/lib/aiInsights";

const plan = vi.hoisted(() => ({ state: undefined as string | undefined }));
vi.mock("@/hooks/usePlanUsage", () => ({
  usePlanUsage: () => ({ data: plan.state ? { ai_credits: { state: plan.state } } : undefined, role: "user", isOwner: true, refetch: () => {}, invalidate: () => {} }),
}));

const UI = { selectedMetricId: null, selectedCategoryId: null, selectedReportId: null, currentPeriodId: null };
const renderPanel = (surface: PlatformAgentSurface = "founder_dashboard") =>
  render(
    <MemoryRouter>
      <PlatformAgentPanel open onOpenChange={() => {}} companyId="c1" surface={surface} uiContext={UI} />
    </MemoryRouter>,
  );

describe("Asistente: ejemplos clicables (INV-43)", () => {
  it("un ejemplo rellena el campo y no envía nada", () => {
    plan.state = "ok";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "¿Qué debería priorizar esta semana?" }));
    expect(screen.getByRole("textbox", { name: "Escribe tu pedido…" })).toHaveValue("¿Qué debería priorizar esta semana?");
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith("/platform-agent"))).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it("el alto del ejemplo crece con el texto: sin alto fijo, con mínimo y padding vertical (jsdom no mide píxeles)", () => {
    plan.state = "ok";
    renderPanel();
    const buttons = screen.getByTestId("ai-examples").querySelectorAll("button");
    expect(buttons.length).toBeGreaterThan(0);
    buttons.forEach((b) => {
      expect(b).not.toHaveClass("h-8");
      expect(b).not.toHaveClass("h-btn-sm");
      expect(b).toHaveClass("h-auto", "min-h-btn-sm", "py-1");
    });
  });

  it("sin créditos o con la IA no disponible no ofrece ejemplos", () => {
    for (const state of ["exhausted", "unavailable"]) {
      plan.state = state;
      const { unmount } = renderPanel();
      expect(screen.queryByTestId("ai-examples")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("ningún ejemplo promete algo que no existe", () => {
    const surfaces: PlatformAgentSurface[] = ["metrics", "investor_portfolio", "investor_overview", "investor_reporting", "investor_data_room", "investor_tasks", "founder_dashboard", "founder_roadmap", "founder_data_room", "report_editor", "admin_dashboard"];
    for (const s of surfaces) for (const ex of surfaceExamples(s)) expect(ex).not.toMatch(/post-ronda|agrega el ARR/i);
  });
});
