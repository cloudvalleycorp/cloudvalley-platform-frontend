import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RouteTitle } from "./RouteTitle";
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
