import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RequireStartup } from "./RequireStartup";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: unknown }) => <div data-testid="layout">{children as never}</div> }));
vi.mock("@/components/NoMembershipScreen", () => ({ NoMembershipScreen: ({ role }: { role: string }) => <p>Aún no tienes una startup ({role})</p> }));

const renderIt = () =>
  render(
    <MemoryRouter>
      <RequireStartup>
        <p>pantalla de la startup</p>
      </RequireStartup>
    </MemoryRouter>,
  );

describe("RequireStartup", () => {
  beforeEach(() => {
    auth.v = { loading: false, user: { id: "u" }, role: "user", company_id: null, email: "f@x.com" };
  });
  afterEach(() => vi.restoreAllMocks());

  it("startup sin organización: explica en vez de mostrar la sección, y la sección ni se monta", () => {
    renderIt();
    expect(screen.getByText(/Aún no tienes una startup/)).toBeInTheDocument();
    expect(screen.queryByText("pantalla de la startup")).not.toBeInTheDocument();
  });

  it("startup con organización: muestra la sección", () => {
    auth.v = { ...auth.v, company_id: "c1" };
    renderIt();
    expect(screen.getByText("pantalla de la startup")).toBeInTheDocument();
  });

  it.each([
    ["cargando la sesión", { loading: true }],
    ["sin sesión", { user: null }],
    ["otro rol (la propia página decide)", { role: "investor" }],
    ["admin (la propia página decide)", { role: "admin" }],
  ])("no decide %s", (_name, patch) => {
    auth.v = { ...auth.v, ...patch };
    renderIt();
    expect(screen.getByText("pantalla de la startup")).toBeInTheDocument();
  });
});

/**
 * Cobertura de rutas: una sección de la startup nueva no puede olvidarse del guardián.
 * Las rutas de la startup que NO se envuelven están aquí con su motivo; cualquier otra ruta de startup en App.tsx debe ir envuelta.
 */
describe("rutas de la startup en App.tsx", () => {
  const source = readFileSync(resolve(__dirname, "../App.tsx"), "utf-8");
  const FOUNDER_ROUTES = [
    "/roadmap",
    "/metrics",
    "/metrics/:metricId",
    "/growth-tracker/sheets",
    "/reporting/:reportId",
    "/data-room",
  ];
  // Ya resuelven la falta de startup dentro de la página (pantalla propia) o no son de la startup.
  const SELF_HANDLED = ["/dashboard", "/reporting", "/plan", "/settings", "/settings/memoria", "/settings/conexiones-ia", "/account", "/conexiones", "/onboarding", "/invitations", "/conectar-ia/:txId"];

  it.each(FOUNDER_ROUTES)("%s va envuelta en RequireStartup", (path) => {
    const line = source.split("\n").find((l) => l.includes(`path="${path}"`));
    expect(line, `no existe la ruta ${path}`).toBeDefined();
    expect(line).toContain("<RequireStartup>");
  });

  it("toda ruta de la startup nueva está envuelta o declarada como autosuficiente", () => {
    const wrapped = source.split("\n").filter((l) => l.includes("<RequireStartup>"));
    expect(wrapped.length).toBe(FOUNDER_ROUTES.length);
    // Rutas que no son de otro rol ni están declaradas: obliga a decidir al agregar una.
    const known = new Set([...FOUNDER_ROUTES, ...SELF_HANDLED]);
    const unknown = [...source.matchAll(/<Route path="([^"]+)"/g)]
      .map((m) => m[1])
      .filter((p) => !p.startsWith("/admin") && !["/", "/login", "/r", "*", "/invitacion-fondo", "/design-system"].includes(p))
      .filter((p) => !["/overview", "/portfolio", "/companies/:company_id", "/tasks", "/requisitos", "/funds/:fund_id", "/analiticas", "/portfolio/:company_id"].includes(p))
      .filter((p) => !known.has(p));
    expect(unknown, `ruta nueva sin clasificar: decide si va en RequireStartup o es autosuficiente`).toEqual([]);
  });
});
