import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { PlatformAgentPanel } from "@/components/ai/PlatformAgentPanel";
import { ASSISTANT_PANEL_ID } from "@/hooks/useAssistantDocked";

vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ data: undefined, role: "user", isOwner: true, refetch: () => {}, invalidate: () => {} }) }));

const UI = { selectedMetricId: null, selectedCategoryId: null, selectedReportId: null, currentPeriodId: null };

function Harness({ removeLater = false }: { removeLater?: boolean }) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(true);
  return (
    <MemoryRouter>
      <button type="button" aria-label="Asistente" aria-controls={ASSISTANT_PANEL_ID} aria-expanded={open}>
        Asistente
      </button>
      {sheet && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            // La ficha se cierra al preguntar: su botón desaparece (en el mismo paso o un poco después, por la animación).
            if (removeLater) setTimeout(() => setSheet(false), 0);
            else setSheet(false);
          }}
        >
          Preguntar al Asistente
        </button>
      )}
      <PlatformAgentPanel open={open} onOpenChange={setOpen} companyId="c1" surface="founder_dashboard" uiContext={UI} />
    </MemoryRouter>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Asistente: foco al cerrar cuando quien lo abrió ya no existe", () => {
  it("vuelve al botón Asistente del encabezado, no a <body>", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ conversations: [] }), { status: 200 })));
    render(<Harness />);
    const ask = screen.getByRole("button", { name: "Preguntar al Asistente" });
    ask.focus();
    await act(async () => {
      fireEvent.click(ask);
    });
    expect(screen.queryByRole("button", { name: "Preguntar al Asistente" })).toBeNull();
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Asistente" }));
  });

  it("también si el botón de origen desaparece un poco después de abrir", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ conversations: [] }), { status: 200 })));
    render(<Harness removeLater />);
    const ask = screen.getByRole("button", { name: "Preguntar al Asistente" });
    ask.focus();
    await act(async () => {
      fireEvent.click(ask);
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.queryByRole("button", { name: "Preguntar al Asistente" })).toBeNull();
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Asistente" }));
    vi.useRealTimers();
  });
});
