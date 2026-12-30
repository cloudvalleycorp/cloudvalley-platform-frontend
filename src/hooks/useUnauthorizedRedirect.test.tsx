import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { useUnauthorizedRedirect } from "./useUnauthorizedRedirect";

function Probe({ status }: { status: number | null | undefined }) {
  useUnauthorizedRedirect(status);
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

const real = window.location;
const assign = vi.fn();
const stubLocation = (pathname: string, search = "") =>
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });

afterEach(() => {
  assign.mockClear();
  Object.defineProperty(window, "location", { configurable: true, value: real });
});

describe("useUnauthorizedRedirect", () => {
  it("un 401 recarga hacia /login?next= una sola vez y NO navega con el router (el usuario viejo sigue en memoria)", () => {
    stubLocation("/roadmap", "?x=1");
    const { rerender } = render(<MemoryRouter initialEntries={["/roadmap?x=1"]}><Probe status={401} /></MemoryRouter>);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith("/login?next=%2Froadmap%3Fx%3D1");
    expect(screen.getByTestId("where").textContent).toBe("/roadmap?x=1");
    rerender(<MemoryRouter initialEntries={["/roadmap?x=1"]}><Probe status={401} /></MemoryRouter>);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("otros estados no redirigen", () => {
    stubLocation("/roadmap");
    for (const status of [null, undefined, 200, 403, 500]) {
      render(<MemoryRouter><Probe status={status} /></MemoryRouter>);
    }
    expect(assign).not.toHaveBeenCalled();
  });

  it("ya en /login no pisa el ?next= ya fijado", () => {
    stubLocation("/login", "?next=%2Fdata-room");
    render(<MemoryRouter initialEntries={["/login?next=%2Fdata-room"]}><Probe status={401} /></MemoryRouter>);
    expect(assign).not.toHaveBeenCalled();
  });
});
