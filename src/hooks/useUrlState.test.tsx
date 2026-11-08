import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useUrlPanel, useUrlPatch, useUrlState } from "./useUrlState";

const wrap = (initial: string) => ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[initial]}>{children}</MemoryRouter>;

function useProbe(initialOptions: { replace?: boolean } = {}) {
  const state = useUrlState<"a" | "b">("vista", "a", { allowed: ["a", "b"], ...initialOptions });
  const loc = useLocation();
  const nav = useNavigate();
  const patch = useUrlPatch();
  return { state, loc, nav, patch };
}

describe("useUrlState", () => {
  it("lee el valor de la URL", () => {
    const { result } = renderHook(() => useProbe(), { wrapper: wrap("/x?vista=b") });
    expect(result.current.state[0]).toBe("b");
  });
  it("un valor inválido devuelve el por defecto y lo informa", () => {
    const { result } = renderHook(() => useProbe(), { wrapper: wrap("/x?vista=zzz") });
    expect(result.current.state[0]).toBe("a");
    expect(result.current.state[2].invalid).toBe("zzz");
  });
  it("cambiar con push agrega una entrada: Atrás vuelve al valor anterior", () => {
    const { result } = renderHook(() => useProbe(), { wrapper: wrap("/x") });
    act(() => result.current.state[1]("b"));
    expect(result.current.loc.search).toBe("?vista=b");
    act(() => result.current.nav(-1));
    expect(result.current.loc.search).toBe("");
  });
  it("cambiar con replace no agrega entrada", () => {
    const { result } = renderHook(() => useProbe({ replace: true }), { wrapper: wrap("/x") });
    act(() => result.current.state[1]("b"));
    act(() => result.current.nav(-1));
    // sin entrada previa en el historial, Atrás no cambia nada
    expect(result.current.loc.search).toBe("?vista=b");
  });
  it("el valor por defecto se quita de la URL y conserva los demás params", () => {
    const { result } = renderHook(() => useProbe(), { wrapper: wrap("/x?vista=b&q=1") });
    act(() => result.current.state[1]("a"));
    expect(result.current.loc.search).toBe("?q=1");
  });
  it("useUrlPatch cambia varios params en una sola entrada", () => {
    const { result } = renderHook(() => useProbe(), { wrapper: wrap("/x?q=1") });
    act(() => result.current.patch({ vista: "b", q: null, mes: "2026-03" }));
    expect(result.current.loc.search).toBe("?vista=b&mes=2026-03");
  });
});

describe("useUrlPanel", () => {
  function usePanel() {
    const panel = useUrlPanel("compartir-documento-d1");
    const loc = useLocation();
    const nav = useNavigate();
    return { panel, loc, nav };
  }
  it("abre por enlace", () => {
    const { result } = renderHook(() => usePanel(), { wrapper: wrap("/data-room?panel=compartir-documento-d1") });
    expect(result.current.panel[0]).toBe(true);
  });
  it("abrir hace push (Atrás lo cierra) y cerrar limpia el param", () => {
    const { result } = renderHook(() => usePanel(), { wrapper: wrap("/data-room") });
    act(() => result.current.panel[1](true));
    expect(result.current.loc.search).toBe("?panel=compartir-documento-d1");
    act(() => result.current.nav(-1));
    expect(result.current.panel[0]).toBe(false);
    act(() => result.current.panel[1](true));
    act(() => result.current.panel[1](false));
    expect(result.current.loc.search).toBe("");
  });
  it("otro panel abierto no lo abre", () => {
    const { result } = renderHook(() => usePanel(), { wrapper: wrap("/data-room?panel=actividad-documento-d1") });
    expect(result.current.panel[0]).toBe(false);
  });
});
