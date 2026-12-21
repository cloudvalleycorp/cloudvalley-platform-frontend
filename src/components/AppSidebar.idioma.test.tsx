import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";

// INV-19 / INV-20: la navegación va en español. Solo se conservan en su idioma los términos instalados del glosario
// (Portfolio, Reporting, Data Room, Dashboard). Las formas en inglés de abajo no deben volver al menú de ningún rol.
const auth = vi.hoisted(() => ({ role: "user" as "user" | "investor" | "admin" }));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    role: auth.role,
    isAdmin: auth.role === "admin",
    isOrgViewer: auth.role === "investor",
    fund_id: auth.role === "investor" ? "f1" : null,
    company_id: auth.role === "user" ? "c1" : null,
    is_owner: true,
    portfolio_company_ids: ["a", "b"],
    portfolio_company_names: [],
    signOut: vi.fn(),
  }),
}));
vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ connections: [] }) })));

const FORMAS_EN_INGLES = ["Overview", "Tasks", "Activity", "Inversor", "Investor", "Ajustes"];

function menuDe(role: typeof auth.role, path: string): string[] {
  auth.role = role;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return [...document.querySelectorAll("a, button")].map((el) => (el.textContent ?? "").trim()).filter(Boolean);
}

describe("Menú lateral: idioma de la navegación (INV-19, INV-20)", () => {
  it.each([
    ["investor", "/overview"],
    ["user", "/metrics"],
    ["admin", "/admin"],
  ] as const)("el menú del rol %s no usa formas en inglés ni el nombre viejo", (role, path) => {
    const textos = menuDe(role, path);
    expect(textos.length).toBeGreaterThan(3);
    for (const forma of FORMAS_EN_INGLES) expect(textos).not.toContain(forma);
  });

  it("el rol fondo no tiene Gestión en el menú: pasa a Requisitos (INV-17)", () => {
    const textos = menuDe("investor", "/overview");
    expect(textos).not.toContain("Gestión");
    expect(textos).toContain("Requisitos");
  });

  it("el fondo ve Resumen y Tareas", () => {
    expect(menuDe("investor", "/overview")).toEqual(expect.arrayContaining(["Resumen", "Tareas"]));
  });

  it("la startup ve Métricas y Valores como ítems directos, sin Resumen", () => {
    const textos = menuDe("user", "/metrics");
    expect(textos).toEqual(expect.arrayContaining(["Métricas", "Valores", "Tareas"]));
    expect(textos).not.toContain("Resumen");
  });
});
