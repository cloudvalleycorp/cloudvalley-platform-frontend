import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AnchorBlock } from "@/components/AnchorBlock";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";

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
