import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { GlobalSearch } from "@/components/investor/GlobalSearch";

const portfolio = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const roadmap = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => portfolio.v }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => roadmap.v }));

beforeEach(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= vi.fn();
  portfolio.v = { tasks: [], isError: false, errorStatus: null, retry: vi.fn() };
  roadmap.v = { tasks: [], error: false, errorStatus: null, retry: vi.fn() };
});

const renderSearch = (role: "investor" | "user") =>
  render(
    <MemoryRouter initialEntries={["/overview"]}>
      <Routes>
        <Route path="/overview" element={<GlobalSearch open onOpenChange={vi.fn()} companies={[]} role={role} companyId="c1" />} />
        <Route path="/login" element={<div>pantalla de login</div>} />
      </Routes>
    </MemoryRouter>
  );

describe("GlobalSearch: error al cargar tareas", () => {
  it("fondo: con un 500 avisa dentro del panel y permite reintentar", () => {
    portfolio.v = { ...portfolio.v, isError: true, errorStatus: 500 };
    renderSearch("investor");
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar las tareas");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(portfolio.v.retry).toHaveBeenCalledTimes(1);
  });

  it("startup: con un fallo de red avisa y reintenta con el roadmap", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: null };
    renderSearch("user");
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar las tareas");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(roadmap.v.retry).toHaveBeenCalledTimes(1);
  });

  it("un 403 se dice como falta de permiso, sin Reintentar", () => {
    portfolio.v = { ...portfolio.v, isError: true, errorStatus: 403 };
    renderSearch("investor");
    expect(screen.getByRole("alert")).toHaveTextContent("No tienes permiso para ver las tareas");
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("un 401 lleva a login", () => {
    portfolio.v = { ...portfolio.v, isError: true, errorStatus: 401 };
    renderSearch("investor");
    expect(screen.getByText("pantalla de login")).toBeInTheDocument();
  });

  it("sin error no hay aviso", () => {
    renderSearch("investor");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
