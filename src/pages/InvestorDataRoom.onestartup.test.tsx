import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import InvestorDataRoom from "@/pages/InvestorDataRoom";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", isOrgViewer: true, fund_name: "F", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], user_id: "u1" }),
}));
vi.mock("@/hooks/useUnauthorizedRedirect", () => ({ useUnauthorizedRedirect: () => {} }));
vi.mock("@/hooks/useDocumentViewTracking", () => ({ useDocumentViewTracking: () => ({ trackOpen: vi.fn() }) }));
vi.mock("@/hooks/useSegmentFilter", () => ({ useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined }) }));

// AUD-258/165: el servidor pagina en modo company_ids (tope 200 por página). Con una startup elegida el árbol debe tener los 450.
const TOTAL = 450;
const all = Array.from({ length: TOTAL }, (_, i) => ({
  id: `d${i + 1}`, name: `Doc ${i + 1}`, company_id: "c1", company_name: "Acme", created_at: "2026-12-11T12:00:00Z", file_url: "https://x.example/a.pdf",
}));
const fetched: URL[] = [];
function api(input: unknown) {
  const url = new URL(String(input));
  fetched.push(url);
  const size = Math.min(Number(url.searchParams.get("page_size") ?? 50), 200);
  const page = Number(url.searchParams.get("page") ?? 1);
  const effective = size;
  return new Response(JSON.stringify({ documents: all.slice((page - 1) * effective, page * effective), total: TOTAL, page, page_size: effective }), { status: 200 });
}

beforeEach(() => {
  fetched.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: unknown) => api(input)));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

describe("InvestorDataRoom con una startup elegida", () => {
  it("trae todas las páginas, no solo la primera", async () => {
    const router = createMemoryRouter([{ path: "/data-room", element: <InvestorDataRoom /> }], { initialEntries: ["/data-room"] });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}><RouterProvider router={router} /></QueryClientProvider>);
    fireEvent.change(await screen.findByLabelText("Startup"), { target: { value: "c1" } });
    await waitFor(() => expect(fetched.filter((u) => u.searchParams.get("company_ids") === "c1").length).toBe(3));
    await screen.findByText(/· 450 documentos/, undefined, { timeout: 3000 });
    expect(screen.queryByText(/Se muestran/)).not.toBeInTheDocument();
    const pages = fetched.filter((u) => u.searchParams.get("company_ids") === "c1").map((u) => u.searchParams.get("page"));
    expect(pages).toEqual(["1", "2", "3"]); // 200 + 200 + 50
  });
});
