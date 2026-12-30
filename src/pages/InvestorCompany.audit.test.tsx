import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { RouteTitle } from "@/components/RouteTitle";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorCompany from "@/pages/InvestorCompany";
import { latestUpdate, readShareInfo } from "@/hooks/useConnectedCompanyMetrics";

const toastInfo = vi.hoisted(() => vi.fn());
const sharedState = vi.hoisted(() => ({ reports: {} as Record<string, unknown>, docs: {} as Record<string, unknown> }));
const metricsState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const roadmapState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("sonner", () => ({ toast: { info: toastInfo, error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/profile/StartupDescriptionSection", () => ({ StartupDescriptionSection: () => null }));
vi.mock("@/components/metrics/MetricInfoSheet", () => ({ MetricInfoSheet: () => null }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, isOrgViewer: true, fund_name: "F", portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Acme", "Beta"], user_id: "u1" }),
}));
vi.mock("@/hooks/useConnectedCompanyMetrics", async (orig) => ({
  ...(await orig<typeof import("@/hooks/useConnectedCompanyMetrics")>()),
  useConnectedCompanyMetrics: () => metricsState.v,
}));
vi.mock("@/hooks/useSharedFinancialReports", () => ({ useSharedFinancialReports: () => sharedState.reports }));
vi.mock("@/hooks/useSharedDocuments", () => ({ useSharedDocuments: () => sharedState.docs }));
vi.mock("@/hooks/useSharedRoadmap", () => ({ useSharedRoadmap: () => roadmapState.v }));
vi.mock("@/hooks/useUnauthorizedRedirect", () => ({ useUnauthorizedRedirect: () => {} }));
const activityState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => activityState.v }));
vi.mock("@/hooks/useRoadmapPillars", () => ({ useRoadmapPillars: () => ({ pillars: [], isError: false, retry: vi.fn() }) }));
vi.mock("@/hooks/useReportViewTracking", () => ({ useReportViewTracking: () => {} }));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {} }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {} }) }));
vi.mock("@/hooks/useDeleteStartupTask", () => ({ useDeleteStartupTask: () => ({ deleteTask: vi.fn(), deleting: false }) }));
vi.mock("@/hooks/useMetricReportData", () => ({
  useMetricReportData: () => ({ inputsForPeriod: () => ({}), currentInputs: {}, prevInputs: {}, prev: { m: 1, y: 2026 }, historyInputs: {}, formulaHistory: {}, baseRawFieldPeriods: [] }),
}));

const def = (id: string, name: string, cls: string) => ({ id, name, metric_class: cls, metric_type: "input", input_key: id, unit: null });

beforeEach(() => {
  toastInfo.mockClear();
  activityState.v = { events: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  roadmapState.v = { tasks: [], forbidden: false, readinessScore: 64, readinessApplicable: true };
  metricsState.v = { metrics: [def("a", "Ventas", "standard")], entries: {}, loading: false, forbidden: false, updatedAt: "2026-10-20T12:00:00+00:00" };
  sharedState.reports = { reports: [], selectedId: null, setSelectedId: vi.fn(), forbidden: false };
  sharedState.docs = { documents: [], loading: false, isError: false, forbidden: false };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ company_id: "c1", name: "Acme", stage: null }) })));
});

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/companies/:company_id" element={<InvestorCompany />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("InvestorCompany: Update fijo sin período (AUD-289)", () => {
  it("dice que el período no se indicó en vez de ofrecer elegir un mes que no está en lo enviado", async () => {
    sharedState.reports = {
      reports: [{ report_id: "r1", name: "Update", period: null, version: 1 }], selectedId: "r1", setSelectedId: vi.fn(), forbidden: false,
      loadingReports: false, loadingDetail: false, isError: false, mode: "fixed", period: null, sections: [], unavailable: false, snapshotMissing: false,
      valuesSnapshot: null, publishedAt: null, dataUpdatedAt: null, numberFormat: null, timezone: null, errorStatus: null, retry: vi.fn(),
    };
    renderAt("/companies/c1?tab=updates");
    expect(await screen.findByText("Período no indicado")).toBeInTheDocument();
  });
});

describe("InvestorCompany: documento compartido sin abrir (AUD-356)", () => {
  it("un ?doc= que no está compartido avisa una vez en vez de ignorarse", async () => {
    renderAt("/companies/c1?tab=data-room&doc=ghost");
    await waitFor(() => expect(toastInfo).toHaveBeenCalledWith("Ese documento ya no está compartido contigo o no existe."));
    expect(toastInfo).toHaveBeenCalledTimes(1);
  });

  it("mientras la lista carga no avisa que el documento no existe", () => {
    sharedState.docs = { documents: [], loading: true, isError: false, forbidden: false };
    renderAt("/companies/c1?tab=data-room&doc=ghost");
    expect(toastInfo).not.toHaveBeenCalledWith("Ese documento ya no está compartido contigo o no existe.");
  });
});
