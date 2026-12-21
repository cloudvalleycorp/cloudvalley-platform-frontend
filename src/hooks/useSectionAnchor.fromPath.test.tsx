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
      <section id="bloque-memoria" tabIndex={-1} />
      <section id="bloque-perfil" tabIndex={-1} />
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
  it("fromPath tiene prioridad sobre ?bloque=", () => {
    const { getByTestId } = setup("/x?bloque=perfil", { ids: ["memoria", "perfil"], fromPath: "memoria" });
    expect(getByTestId("active").textContent).toBe("memoria");
    expect(document.activeElement?.id).toBe("bloque-memoria");
  });

  it("sin fromPath usa ?bloque= y un id desconocido se ignora", () => {
    const a = setup("/x?bloque=perfil", { ids: ["perfil"] });
    expect(a.getByTestId("active").textContent).toBe("perfil");
    a.unmount();
    const b = setup("/x?bloque=zzz", { ids: ["perfil"] });
    expect(b.getByTestId("active").textContent).toBe("ninguno");
    expect(b.scroll).not.toHaveBeenCalled();
  });

  it("no enfoca mientras ready es false y enfoca al pasar a true", () => {
    const { scroll, rerender } = setup("/x", { ids: ["memoria"], ready: false, fromPath: "memoria" });
    expect(scroll).not.toHaveBeenCalled();
    rerender(
      <MemoryRouter initialEntries={["/x"]}>
        <Host ids={["memoria"]} ready fromPath="memoria" />
      </MemoryRouter>
    );
    expect(scroll).toHaveBeenCalled();
  });

  it("volver al mismo bloque con una navegación nueva vuelve a enfocar (depende de location.key)", () => {
    const { scroll } = setup("/x?bloque=perfil", { ids: ["perfil"] });
    expect(scroll).toHaveBeenCalledTimes(1);
    (document.activeElement as HTMLElement).blur();
    act(() => nav("/x?bloque=perfil"));
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(document.activeElement?.id).toBe("bloque-perfil");
  });
});
