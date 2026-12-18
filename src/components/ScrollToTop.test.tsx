import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Link, useNavigate } from "react-router-dom";
import { ScrollToTop } from "./ScrollToTop";

const scrollTo = vi.fn();
beforeEach(() => {
  scrollTo.mockClear();
  vi.stubGlobal("scrollTo", scrollTo);
});

function Harness() {
  const navigate = useNavigate();
  return (
    <>
      <ScrollToTop />
      <Link to="/otra">ir</Link>
      <Link to="/inicio?tab=x">query</Link>
      <button onClick={() => navigate(-1)}>atras</button>
      <main id="main-content" />
    </>
  );
}
const setup = () => render(<MemoryRouter initialEntries={["/inicio"]}><Harness /></MemoryRouter>);

describe("ScrollToTop (INV-46)", () => {
  it("al navegar a otra ruta vuelve arriba", () => {
    setup();
    scrollTo.mockClear();
    fireEvent.click(screen.getByText("ir"));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });
  it("un cambio solo de query no mueve el scroll", () => {
    setup();
    scrollTo.mockClear();
    fireEvent.click(screen.getByText("query"));
    expect(scrollTo).not.toHaveBeenCalled();
  });
  it("atrás no lo pisa", () => {
    setup();
    fireEvent.click(screen.getByText("ir"));
    scrollTo.mockClear();
    fireEvent.click(screen.getByText("atras"));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
