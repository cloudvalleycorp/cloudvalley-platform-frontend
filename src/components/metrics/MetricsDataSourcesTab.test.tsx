import { afterEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MetricsDataSourcesTab } from "@/components/metrics/MetricsDataSourcesTab";

afterEach(() => vi.restoreAllMocks());

function renderTab(isOwner: boolean) {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({}), { status: isOwner ? 200 : 403 }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <MetricsDataSourcesTab companyId="c1" isOwner={isOwner} connections={[]} accounts={[]} metrics={[]} rawFields={[]} loading={false} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return fetchMock;
}

describe("MetricsDataSourcesTab: miembro sin permisos de dueño (N-2)", () => {
  it("no pide list-google-accounts", async () => {
    const fetchMock = renderTab(false);
    await new Promise((r) => setTimeout(r, 50));
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("list-google-accounts"))).toBe(false);
  });

  it("el dueño sí lo pide", async () => {
    const fetchMock = renderTab(true);
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("list-google-accounts"))).toBe(true));
  });
});
