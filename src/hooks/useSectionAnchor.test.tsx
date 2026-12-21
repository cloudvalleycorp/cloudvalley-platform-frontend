import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useSearchParams } from "react-router-dom";
import { AnchorBlock } from "@/components/AnchorBlock";
import { REALIGN_MAX_MS, useSectionAnchor } from "@/hooks/useSectionAnchor";

const success = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (m: string) => success(m), error: vi.fn() } }));

function Page() {
  useSectionAnchor(["registro", "enlaces"]);
  return (
    <>
      <AnchorBlock id="registro" label="Registro"><p>a</p></AnchorBlock>
      <AnchorBlock id="enlaces" label="Enlaces"><p>b</p></AnchorBlock>
    </>
  );
}
const renderAt = (url: string) => render(<MemoryRouter initialEntries={[url]}><Page /></MemoryRouter>);

describe("useSectionAnchor", () => {
  it("?bloque= conocido hace scroll y da foco al bloque", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderAt("/admin/plans?bloque=enlaces");
    expect(scroll).toHaveBeenCalled();
    expect(screen.getByTestId("bloque-enlaces")).toHaveFocus();
  });

  it("un valor desconocido se ignora sin error", () => {
    renderAt("/admin/plans?bloque=nada");
    expect(screen.getByTestId("bloque-registro")).not.toHaveFocus();
    expect(screen.getByTestId("bloque-enlaces")).not.toHaveFocus();
  });

  it("copiar enlace al bloque escribe la URL con ?bloque=", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderAt("/");
    fireEvent.click(screen.getByRole("button", { name: /Copiar enlace a este bloque: Registro/ }));
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/?bloque=registro`));
    expect(success).toHaveBeenCalledWith("Enlace copiado.");
  });
});

describe("useSectionAnchor: cambio interno", () => {
  function InternalPage() {
    const internal = useRef(false);
    const [, setParams] = useSearchParams();
    useSectionAnchor(["registro", "enlaces"], true, internal);
    return (
      <>
        <button onClick={() => { internal.current = true; setParams({ bloque: "enlaces" }, { replace: true }); }}>interno</button>
        <button onClick={() => setParams({ bloque: "registro" })}>externo</button>
        <AnchorBlock id="registro" label="Registro"><p>a</p></AnchorBlock>
        <AnchorBlock id="enlaces" label="Enlaces"><p>b</p></AnchorBlock>
      </>
    );
  }

  it("un cambio marcado como interno no hace scroll ni foco, y la marca se baja: el siguiente cambio externo sí", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<MemoryRouter initialEntries={["/x"]}><InternalPage /></MemoryRouter>);
    fireEvent.click(screen.getByText("interno"));
    expect(scroll).not.toHaveBeenCalled();
    expect(screen.getByTestId("bloque-enlaces")).not.toHaveFocus();
    fireEvent.click(screen.getByText("externo"));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("bloque-registro")).toHaveFocus();
  });
});

describe("useSectionAnchor: realineado mientras la página crece", () => {
  const observers: { cb: () => void; disconnect: ReturnType<typeof vi.fn> }[] = [];
  const realRO = globalThis.ResizeObserver;
  beforeEach(() => {
    observers.length = 0;
    globalThis.ResizeObserver = class {
      disconnect = vi.fn();
      constructor(public cb: () => void) {
        observers.push(this);
      }
      observe() {}
      unobserve() {}
    } as unknown as typeof ResizeObserver;
  });
  afterEach(() => {
    globalThis.ResizeObserver = realRO;
    vi.useRealTimers();
  });
  const grow = () => act(() => observers.filter((o) => !o.disconnect.mock.calls.length).forEach((o) => o.cb()));

  it("vuelve a alinear el bloque cuando el contenido cambia de alto", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderAt("/x?bloque=enlaces");
    expect(scroll).toHaveBeenCalledTimes(1);
    grow();
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll).toHaveBeenLastCalledWith({ block: "start" });
  });

  it.each(["wheel", "touchstart", "keydown", "mousedown"])("deja de realinear tras la interacción del usuario (%s)", (ev) => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderAt("/x?bloque=enlaces");
    fireEvent(window, new Event(ev));
    grow();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  it("deja de realinear tras el tope de tiempo", () => {
    vi.useFakeTimers();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderAt("/x?bloque=enlaces");
    act(() => void vi.advanceTimersByTime(REALIGN_MAX_MS + 1));
    grow();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("se desconecta al desmontar", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { unmount } = renderAt("/x?bloque=enlaces");
    unmount();
    expect(observers[0].disconnect).toHaveBeenCalled();
  });
});
