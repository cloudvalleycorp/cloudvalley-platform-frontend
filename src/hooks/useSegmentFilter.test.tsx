import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useSegmentFilter } from "./useSegmentFilter";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
const seg = vi.hoisted(() => ({ v: { segments: [{ segment_id: "s1", company_ids: ["a"] }], loading: false } }));
vi.mock("@/hooks/useSegments", () => ({ useSegments: () => seg.v }));

const wrap = (url: string) => ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>;
const companies = [{ id: "a", name: "A" }, { id: "b", name: "B" }];

describe("useSegmentFilter: el segmento vive en ?segmento=", () => {
  it("abre con el segmento del enlace y filtra", () => {
    const { result } = renderHook(() => useSegmentFilter(companies), { wrapper: wrap("/p?segmento=s1") });
    expect(result.current.selectedSegmentId).toBe("s1");
    expect(result.current.filteredCompanies.map((c) => c.id)).toEqual(["a"]);
  });
  it("elegir un segmento escribe la URL con replace y 'todos' la limpia", () => {
    const { result } = renderHook(() => ({ f: useSegmentFilter(companies), loc: useLocation() }), { wrapper: wrap("/p") });
    act(() => result.current.f.setSelectedSegmentId("s1"));
    expect(result.current.loc.search).toBe("?segmento=s1");
    act(() => result.current.f.setSelectedSegmentId(undefined));
    expect(result.current.loc.search).toBe("");
  });
  it("un segmento inexistente vuelve a Todos y limpia la URL", () => {
    const { result } = renderHook(() => ({ f: useSegmentFilter(companies), loc: useLocation() }), { wrapper: wrap("/p?segmento=zzz") });
    expect(result.current.f.selectedSegmentId).toBeUndefined();
    expect(result.current.loc.search).toBe("");
  });
});
