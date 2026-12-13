import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RouteTitle } from "./RouteTitle";
import { useDocumentTitleFor } from "@/hooks/useDocumentTitleFor";
import { titleForPath } from "@/lib/routeTitle";

describe("RouteTitle", () => {
  it("el título cambia por pantalla", () => {
    render(<MemoryRouter initialEntries={["/data-room?tab=accesos"]}><RouteTitle /></MemoryRouter>);
    expect(document.title).toBe("Data Room | CloudValley");
  });
  it("distingue el editor de reportes de la lista y una ruta desconocida", () => {
    expect(titleForPath("/reporting")).toBe("Reporting | CloudValley");
    expect(titleForPath("/reporting/abc")).toBe("Reporte | CloudValley");
    expect(titleForPath("/zzz")).toBe("No encontrada | CloudValley");
  });
});

describe("título de la ficha de una startup (INV-57)", () => {
  function Ficha({ name }: { name: string | null }) {
    useDocumentTitleFor(name, "c1");
    return null;
  }
  it("mientras no hay nombre queda el genérico y con nombre lo usa", () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={["/companies/c1"]}><RouteTitle /><Ficha name={null} /></MemoryRouter>,
    );
    expect(document.title).toBe("Startup | CloudValley");
    rerender(<MemoryRouter initialEntries={["/companies/c1"]}><RouteTitle /><Ficha name="Acme" /></MemoryRouter>);
    expect(document.title).toBe("Acme | CloudValley");
  });
});
