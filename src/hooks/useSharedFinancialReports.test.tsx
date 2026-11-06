import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSharedFinancialReports } from "@/hooks/useSharedFinancialReports";

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const LIST = { reports: [{ report_id: "r1", name: "Octubre", period: "2026-10", published_version: 1, published_at: "2026-10-31T12:00:00+00:00" }] };

function stub(detail: () => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (String(url).includes("list-shared-financial-reports") ? json(LIST) : detail()))
  );
}
afterEach(() => vi.unstubAllGlobals());

describe("useSharedFinancialReports (D55)", () => {
  it("lee el modo del share: fixed trae el snapshot y published_at", async () => {
    stub(() =>
      json({
        sections: [],
        period: "2026-10",
        mode: "fixed",
        published_at: "2026-10-31T12:00:00+00:00",
        data_updated_at: "2026-10-31T12:00:00+00:00",
        values_snapshot: { "2026-10": { m1: { USD: 10 } } },
      })
    );
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("fixed"));
    expect(result.current.valuesSnapshot).toEqual({ "2026-10": { m1: { USD: 10 } } });
    expect(result.current.publishedAt).toBe("2026-10-31T12:00:00+00:00");
  });

  it("un share live ignora un snapshot aunque viniera y deja data_updated_at null si es null", async () => {
    stub(() => json({ sections: [], period: "2026-10", mode: "live", data_updated_at: null, values_snapshot: { x: {} } }));
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.sections).not.toBeNull());
    expect(result.current.mode).toBe("live");
    expect(result.current.valuesSnapshot).toBeNull();
    expect(result.current.dataUpdatedAt).toBeNull();
  });

  it("sin mode (backend viejo) se lee como Siempre al día, sin inferirlo del snapshot", async () => {
    stub(() => json({ sections: [], period: "2026-10", values_snapshot: { "2026-10": {} } }));
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.sections).not.toBeNull());
    expect(result.current.mode).toBe("live");
    expect(result.current.valuesSnapshot).toBeNull();
  });

  it("409 snapshot_missing no es un error técnico ni trae valores", async () => {
    stub(() => json({ code: "snapshot_missing", error: "x" }, 409));
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.snapshotMissing).toBe(true));
    expect(result.current.isError).toBe(false);
    expect(result.current.sections).toBeNull();
  });

  it("un 403 o 404 del detalle (revocado) es 'unavailable', no 'forbidden' ni error", async () => {
    stub(() => json({ error: "x" }, 403));
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.unavailable).toBe(true));
    expect(result.current.forbidden).toBe(false);
    expect(result.current.isError).toBe(false);
  });

  it("un 500 del detalle sigue siendo error con reintento", async () => {
    stub(() => json({}, 500));
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.errorStatus).toBe(500);
  });

  it("usa number_format y timezone de la empresa que manda el servidor (detalle primero, lista después)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("list-shared-financial-reports")
          ? json({ ...LIST, number_format: "en", timezone: "America/Lima" })
          : json({ sections: [], period: "2026-10", mode: "live", number_format: "es", timezone: "Europe/Madrid" })
      )
    );
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.sections).not.toBeNull());
    expect(result.current.numberFormat).toBe("es");
    expect(result.current.timezone).toBe("Europe/Madrid");
  });

  it("sin number_format ni timezone (o inválidos) quedan null: formato por defecto", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("list-shared-financial-reports")
          ? json({ ...LIST, number_format: "xx", timezone: null })
          : json({ sections: [], period: "2026-10", mode: "live" })
      )
    );
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.sections).not.toBeNull());
    expect(result.current.numberFormat).toBeNull();
    expect(result.current.timezone).toBeNull();
  });

  it("Actualizado el sale de data_updated_at: nunca del updated_at del share", async () => {
    stub(() => json({ sections: [], period: "2026-10", mode: "live", updated_at: "2026-10-30T00:00:00+00:00", data_updated_at: null }));
    const { result } = renderHook(() => useSharedFinancialReports("c1"), { wrapper });
    await waitFor(() => expect(result.current.sections).not.toBeNull());
    expect(result.current.dataUpdatedAt).toBeNull();
  });
});
