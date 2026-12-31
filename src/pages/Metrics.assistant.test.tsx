import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Metrics from "@/pages/Metrics";
import type { MetricDef } from "@/lib/metrics";

// Esta prueba monta Metrics con el AppLayout y el AssistantContext REALES: el hook useOpenAssistant no se simula.
// El panel del Asistente se reemplaza por uno mínimo que muestra lo que AppLayout le pasa (abierto, métrica elegida).

const metric = {
  id: "m_cac",
  name: "CAC",
  category: "revenue",
  metric_type: "input",
  input_key: "cac",
  value_type: "money",
  unit: "USD",
  source: null,
  source_connection_id: null,
  formula_expression: null,
  query: null,
  description: "Costo de adquirir un cliente.",
  why_it_matters: null,
  order_index: 0,
} as unknown as MetricDef;

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    user_id: "u1",
    loading: false,
    isOrgViewer: false,
    isAdmin: false,
    role: "user",
    company_id: "c1",
    company_name: "Org",
    fund_id: null,
    fund_name: null,
    is_owner: true,
    email: "m@x.com",
    full_name: "Mario",
    signOut: vi.fn(),
    portfolio_company_ids: [],
    portfolio_company_names: [],
    avatar_url: null,
  }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
vi.mock("@/components/AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/investor/GlobalSearch", () => ({ GlobalSearch: () => null, useGlobalSearchShortcut: () => {} }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({
  PlatformAgentPanel: (props: { open: boolean; uiContext?: { selectedMetricId: string | null } }) => <FakePanel {...props} />,
}));
function FakePanel({ open, uiContext }: { open: boolean; uiContext?: { selectedMetricId: string | null } }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  // Igual que el panel real: al abrir, el foco entra al botón de cerrar.
  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <aside aria-label="Asistente">
      <span data-testid="selected-metric">{uiContext?.selectedMetricId ?? "ninguna"}</span>
      <button ref={closeRef}>Cerrar Asistente</button>
    </aside>
  );
}
vi.mock("@/hooks/useFinancialMetrics", () => ({
  useFinancialMetrics: () => ({
    loading: false,
    refreshing: false,
    notEnabled: false,
    metrics: [metric],
    warnings: [],
    entries: {},
    privacy: {},
    fundRequired: [],
    recordIds: {},
    recordIdsByCurrency: {},
    inputKeyByMetricId: {},
    currencies: {},
    valuesByCurrency: {},
    recordMeta: {},
    logs: [],
    loadingLogs: false,
    togglePrivacy: vi.fn(),
    reload: vi.fn(),
    refresh: vi.fn(),
  }),
}));
vi.mock("@/hooks/useSheetsSources", () => ({
  useSheetsSources: () => ({ rawFields: [], connections: [], accounts: [], loading: false, reload: vi.fn() }),
}));
vi.mock("@/lib/features", async (orig) => ({
  ...(await orig<typeof import("@/lib/features")>()),
  SHEETS_VISIBLE: false,
  usePremiumStatus: () => ({ loading: false, failed: false, locked: false, retry: vi.fn() }),
}));
vi.mock("@/hooks/useCompanySettings", () => ({
  useCompanySettings: () => ({ settings: { number_format: "es", timezone: null }, isLoading: false }),
}));
vi.mock("@/hooks/useMemberNames", () => ({ useMemberNames: () => () => null }));
vi.mock("@/hooks/useMemberPermissions", () => ({ useMemberPermissions: () => ({ permissions: null, loading: false }) }));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {} }) }));
vi.mock("@/hooks/useReadOnly", () => ({ useReadOnly: () => ({ readOnly: false, reason: null, explanation: null, writeProps: {} }) }));
vi.mock("@/hooks/useMemoryBadge", () => ({ useMemoryBadge: () => ({ count: 0, label: "" }) }));
vi.mock("@/components/metrics/AnnualGrid", () => ({
  AnnualGrid: ({ onInfo }: { onInfo: (m: MetricDef) => void }) => <button onClick={() => onInfo(metric)}>abrir ficha</button>,
}));
vi.mock("@/components/metrics/MetricLineagePanel", () => ({ MetricLineagePanel: () => null }));
vi.mock("@/components/metrics/MetricVersionHistoryPanel", () => ({ MetricVersionHistoryPanel: () => null }));

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/metrics" element={<Metrics />} />
          <Route path="/dashboard" element={<p>otra pantalla</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

describe("Valores: Preguntar al Asistente desde la ficha de una métrica (AppLayout y contexto reales)", () => {
  it("abre el panel del Asistente con la métrica elegida", async () => {
    renderAt("/metrics?tab=explorer&view=annual");
    fireEvent.click(screen.getByRole("button", { name: "abrir ficha" }));
    fireEvent.click(await screen.findByRole("button", { name: /Preguntar al Asistente/ }));
    expect(await screen.findByRole("complementary", { name: "Asistente" })).toBeInTheDocument();
    expect(screen.getByTestId("selected-metric")).toHaveTextContent("m_cac");
  });

  it("cierra la ficha al preguntar y el foco queda en el panel del Asistente, no en el botón que abrió la ficha", async () => {
    renderAt("/metrics?tab=explorer&view=annual");
    const opener = screen.getByRole("button", { name: "abrir ficha" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(await screen.findByRole("button", { name: /Preguntar al Asistente/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const close = await screen.findByRole("button", { name: "Cerrar Asistente" });
    // Radix devuelve el foco en un timeout tras desmontar: se espera a que pase antes de comprobar.
    await new Promise((r) => setTimeout(r, 50));
    expect(close).toHaveFocus();
  });
});
