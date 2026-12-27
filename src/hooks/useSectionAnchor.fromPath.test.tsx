import { describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";

let nav: ReturnType<typeof useNavigate>;
function Host({ ids, ready = true, fromPath = null }: { ids: string[]; ready?: boolean; fromPath?: string | null }) {
  nav = useNavigate();
  const active = useSectionAnchor(ids, ready, undefined, fromPath);
  return (
    <div>
      <output data-testid="active">{active ?? "ninguno"}</output>
      <section id="block-memory" tabIndex={-1} />
      <section id="block-profile" tabIndex={-1} />
    </div>
  );
}

function setup(initial: string, props: Parameters<typeof Host>[0]) {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const utils = render(
    <MemoryRouter initialEntries={[initial]}>
      <Host {...props} />
    </MemoryRouter>
  );
  return { scroll, ...utils };
}

describe("useSectionAnchor", () => {
  it("fromPath tiene prioridad sobre ?block=", () => {
    const { getByTestId } = setup("/x?block=profile", { ids: ["memory", "profile"], fromPath: "memory" });
    expect(getByTestId("active").textContent).toBe("memory");
    expect(document.activeElement?.id).toBe("block-memory");
  });

  it("sin fromPath usa ?block= y un id desconocido se ignora", () => {
    const a = setup("/x?block=profile", { ids: ["profile"] });
    expect(a.getByTestId("active").textContent).toBe("profile");
    a.unmount();
    const b = setup("/x?block=zzz", { ids: ["profile"] });
    expect(b.getByTestId("active").textContent).toBe("ninguno");
    expect(b.scroll).not.toHaveBeenCalled();
  });

  it("no enfoca mientras ready es false y enfoca al pasar a true", () => {
    const { scroll, rerender } = setup("/x", { ids: ["memory"], ready: false, fromPath: "memory" });
    expect(scroll).not.toHaveBeenCalled();
    rerender(
      <MemoryRouter initialEntries={["/x"]}>
        <Host ids={["memory"]} ready fromPath="memory" />
      </MemoryRouter>
    );
    expect(scroll).toHaveBeenCalled();
  });

  it("volver al mismo bloque con una navegación nueva vuelve a enfocar (depende de location.key)", () => {
    const { scroll } = setup("/x?block=profile", { ids: ["profile"] });
    expect(scroll).toHaveBeenCalledTimes(1);
    (document.activeElement as HTMLElement).blur();
    act(() => nav("/x?block=profile"));
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(document.activeElement?.id).toBe("block-profile");
  });
});
