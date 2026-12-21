import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Admin from "@/pages/Admin";
import { currentPeriod } from "@/lib/financialData";
import { lastCompletePeriod, periodName } from "@/lib/variation";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const urls: string[] = [];
let failPeriod: string | null = null;
let comparedTo: string | null = null;

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

beforeEach(() => {
  urls.length = 0;
  failPeriod = null;
  comparedTo = null;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    urls.push(url);
    if (url.includes("list-platform-kpis"))
      return json({
        counts: { active_companies: 7, active_funds: 2, active_users: 15 },
        deltas: { active_companies: 1, active_funds: 0, active_users: null },
        compared_to_date: comparedTo,
      });
    if (url.includes("list-report-status")) {
      const period = new URL(url).searchParams.get("period");
      if (period === failPeriod) return json({}, 500);
      return json({ statuses: [{ company_id: "c1", company_name: "Alfa", period, status: "con_errores", last_import_log_id: "l1" }] });
    }
    if (url.includes("list-all-connections")) return json({ connections: [] });
    if (url.includes("list-global-activity")) return json({ events: [] });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Admin: tarjetas de Ecosistema", () => {
  it("cada tarjeta lleva su definición como contexto", async () => {
    renderPage();
    expect(await screen.findAllByText("No incluye cuentas demo. No mide uso.")).toHaveLength(2);
    expect(screen.getByText("Incluye admins. No incluye usuarios de cuentas demo, que la lista sí muestra. No mide uso.")).toBeInTheDocument();
    // El backend excluye las cuentas demo de las tres cifras: ningún texto debe decir que las incluye.
    expect(screen.queryByText(/Incluye[^.]*demo/)).toBeNull();
  });

  it("el cambio dice contra qué fecha compara, no 'este mes' (ADM-16)", async () => {
    comparedTo = "2026-12-12";
    renderPage();
    expect(await screen.findByText("+1 desde el 12 de diciembre de 2026")).toBeInTheDocument();
    expect(screen.getByText("Sin cambios desde el 12 de diciembre de 2026")).toBeInTheDocument();
    expect(screen.getByText("Sin comparación")).toBeInTheDocument();
    expect(screen.queryByText(/este mes/)).toBeNull();
  });

  it("sin fecha de comparación, ninguna tarjeta inventa una: dice Sin comparación", async () => {
    renderPage();
    expect(await screen.findAllByText("Sin comparación")).toHaveLength(3);
    expect(screen.queryByText(/desde el/)).toBeNull();
    expect(await screen.findByText("Ninguna hace más de 7 días")).toBeInTheDocument();
    expect(screen.getByText("Solicitudes sin resolver.")).toBeInTheDocument();
  });

  it.each([
    ["Startups activas", "/admin/companies?estado=active"],
    ["Fondos activos", "/admin/funds?estado=active"],
    ["Usuarios activos", "/admin/users?estado=active"],
  ])("la tarjeta %s lleva a %s", async (label, target) => {
    renderPage();
    const tile = (await screen.findByText(label)).closest("button, [role='button'], a") as HTMLElement;
    expect(tile).not.toBeNull();
    fireEvent.click(tile);
    expect((await screen.findByTestId("where")).textContent).toBe(target);
  });

  it("el CSV rotula cada cifra con lo que incluye", async () => {
    let blob: Blob | null = null;
    URL.createObjectURL = vi.fn((b: Blob) => {
      blob = b;
      return "blob:x";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPage();
    await screen.findByText("Startups activas");
    fireEvent.click(screen.getByRole("button", { name: /Exportar CSV/ }));
    const text = await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.readAsText(blob as unknown as Blob);
    });
    expect(text).toContain("Startups activas (sin cuentas demo),7");
    expect(text).toContain("Fondos activos (sin cuentas demo),2");
    expect(text).toContain("Usuarios activos (incluye admins, sin usuarios de cuentas demo),15");
  });

  it.each([
    ["el último mes cerrado", lastCompletePeriod()],
    ["el mes en curso", currentPeriod()],
  ])("'Necesita atención' muestra los errores de %s, con su mes en el texto y en el enlace", async (_, period) => {
    renderPage();
    const month = periodName(period, new Date().getFullYear());
    const row = await screen.findByRole("link", { name: new RegExp(`Alfa: revisa el import financiero de ${month}`) });
    expect(row).toHaveAttribute("href", `/admin/financial-data?empresa=c1&periodo=${period}`);
    expect(urls.some((u) => u.includes("list-report-status") && u.includes(`period=${period}`))).toBe(true);
  });
});

describe("Admin: 'Necesita atención'", () => {
  it("si falla un solo mes, el aviso lo nombra y el otro sigue visible", async () => {
    failPeriod = lastCompletePeriod();
    renderPage();
    const month = periodName(failPeriod, new Date().getFullYear());
    expect(await screen.findByText(`No pudimos revisar las importaciones de ${month}.`)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Alfa: revisa el import financiero/ })).toBeInTheDocument();
  });

  it("los íconos de los títulos toman tamaño y trazo de los tokens, no números sueltos", async () => {
    renderPage();
    for (const name of [/Necesita atención/, /Actividad reciente/]) {
      const icon = (await screen.findByRole("heading", { name })).querySelector("svg");
      expect(icon).not.toHaveAttribute("width", "16");
      expect(icon).not.toHaveAttribute("stroke-width", "1.5");
    }
  });
});
