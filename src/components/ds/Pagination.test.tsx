import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import { Pagination } from "@/components/ds";
import { clampPage, pageCount } from "@/lib/pagination";

function setup(props: Partial<React.ComponentProps<typeof Pagination>> = {}) {
  const onPageChange = vi.fn();
  const view = render(<Pagination page={2} pageSize={50} total={340} onPageChange={onPageChange} {...props} />);
  return { onPageChange, ...view };
}

describe("Pagination", () => {
  it("muestra el rango, la página y los dos botones dentro de un nav con nombre", () => {
    setup();
    const nav = screen.getByRole("navigation", { name: "Paginación" });
    expect(nav).toHaveTextContent("Mostrando 51 a 100 de 340");
    expect(nav).toHaveTextContent("Página 2 de 7");
    expect(screen.getByRole("button", { name: "Anterior" })).not.toHaveAttribute("aria-disabled");
    expect(screen.getByRole("button", { name: "Siguiente" })).not.toHaveAttribute("aria-disabled");
  });

  it("cambia de página hacia adelante y hacia atrás", () => {
    const { onPageChange } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(onPageChange).toHaveBeenLastCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    expect(onPageChange).toHaveBeenLastCalledWith(1);
  });

  it("en la primera página Anterior no responde y en la última Siguiente no responde", () => {
    const { onPageChange, rerender } = setup({ page: 1 });
    const prev = screen.getByRole("button", { name: "Anterior" });
    expect(prev).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(prev);
    expect(onPageChange).not.toHaveBeenCalled();

    rerender(<Pagination page={7} pageSize={50} total={340} onPageChange={onPageChange} />);
    expect(screen.getByRole("navigation")).toHaveTextContent("Mostrando 301 a 340 de 340");
    const next = screen.getByRole("button", { name: "Siguiente" });
    expect(next).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(next);
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("una página fuera de rango se muestra como la última válida", () => {
    setup({ page: 99 });
    expect(screen.getByRole("navigation")).toHaveTextContent("Página 7 de 7");
  });

  it("con total 0 no se renderiza nada", () => {
    const { container } = setup({ total: 0 });
    expect(container).toBeEmptyDOMElement();
    expect(pageCount(0, 50)).toBe(0);
  });

  it("pageCount y clampPage cubren los bordes de una página pedida por URL", () => {
    expect(pageCount(340, 50)).toBe(7);
    expect(pageCount(350, 50)).toBe(7);
    expect(pageCount(351, 50)).toBe(8);
    expect(clampPage(Number("abc"), 7)).toBe(1);
    expect(clampPage(0, 7)).toBe(1);
    expect(clampPage(-3, 7)).toBe(1);
    expect(clampPage(2.7, 7)).toBe(2);
    expect(clampPage(99, 7)).toBe(7);
    expect(clampPage(5, 0)).toBe(1);
  });

  it("con una sola página muestra solo el resumen, sin botones ni nav", () => {
    setup({ page: 1, total: 12 });
    expect(screen.getByText("Mostrando 1 a 12 de 12")).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("anuncia el cambio de rango en una región aria-live", () => {
    const { rerender, onPageChange } = setup();
    const live = screen.getByText("Mostrando 51 a 100 de 340");
    expect(live).toHaveAttribute("aria-live", "polite");
    rerender(<Pagination page={3} pageSize={50} total={340} onPageChange={onPageChange} />);
    expect(live).toHaveTextContent("Mostrando 101 a 150 de 340");
  });

  it("agrupa los miles de forma pareja en el rango y en la página", () => {
    setup({ page: 120, total: 12345 });
    const nav = screen.getByRole("navigation");
    expect(nav).toHaveTextContent("Mostrando 5.951 a 6.000 de 12.345");
    expect(nav).toHaveTextContent("Página 120 de 247");
  });

  it("debajo de sm el indicador visible es 'X de Y' en una línea y 'Página' queda solo para el lector", () => {
    setup({ page: 1200, total: 123480 });
    const nav = screen.getByRole("navigation");
    const word = [...nav.querySelectorAll("span")].find((s) => s.textContent === "Página ");
    expect(word).toBeDefined();
    expect(word).toHaveClass("max-sm:sr-only");
    const real = word!.parentElement!;
    expect(real).not.toHaveAttribute("aria-hidden");
    expect(real).toHaveTextContent("Página 1.200 de 2.470");
    expect(real.textContent!.slice(word!.textContent!.length)).toBe("1.200 de 2.470");
    // En la media query de sm no vuelve el corte de línea (antes: white-space: normal y "Página 120 de 247" en dos líneas).
    const css = readFileSync("src/components/ds/Pagination.module.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const mobile = css.slice(css.indexOf("@media"));
    expect(mobile).not.toMatch(/white-space:\s*normal/);
    expect(css).toMatch(/\.status\s*\{[^}]*white-space:\s*nowrap/);
  });

  it("reserva el ancho de la página más larga con un fantasma oculto al lector, en la misma celda", () => {
    setup({ page: 9, total: 12345 });
    const ghost = screen.getByRole("navigation").querySelector('[aria-hidden="true"]:not(svg)');
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveTextContent("Página 247 de 247");
    expect(ghost!.parentElement!.firstElementChild).toHaveTextContent("Página 9 de 247");
    const css = readFileSync("src/components/ds/Pagination.module.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).toMatch(/\.status\s*\{[^}]*display:\s*inline-grid/);
    expect(css).toMatch(/\.statusText,\s*\.statusGhost\s*\{[^}]*grid-area:\s*1 \/ 1/);
    expect(css).toMatch(/\.statusGhost\s*\{[^}]*visibility:\s*hidden/);
  });

  it("la región aria-live es la misma al pasar de varias páginas a una y de vuelta", () => {
    const { rerender, onPageChange } = setup();
    const live = screen.getByText("Mostrando 51 a 100 de 340");
    rerender(<Pagination page={1} pageSize={50} total={12} onPageChange={onPageChange} />);
    expect(live).toBeInTheDocument();
    expect(live).toHaveTextContent("Mostrando 1 a 12 de 12");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    rerender(<Pagination page={2} pageSize={50} total={340} onPageChange={onPageChange} />);
    expect(live).toBeInTheDocument();
    expect(live).toHaveTextContent("Mostrando 51 a 100 de 340");
    expect(screen.getByRole("navigation")).toContainElement(live);
  });

  it("acepta un nombre accesible propio", () => {
    setup({ label: "Paginación de documentos" });
    expect(screen.getByRole("navigation", { name: "Paginación de documentos" })).toBeInTheDocument();
  });

  it("cargando: los botones no responden, el nav queda aria-busy y el layout no cambia", () => {
    const { onPageChange } = setup({ loading: true });
    const nav = screen.getByRole("navigation");
    expect(nav).toHaveAttribute("aria-busy", "true");
    expect(nav).toHaveTextContent("Página 2 de 7");
    for (const name of ["Anterior", "Siguiente"]) {
      const btn = screen.getByRole("button", { name });
      expect(btn).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(btn);
    }
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it("error: el mensaje va con role=alert, ligado al nav, y los botones siguen activos para reintentar", () => {
    const { onPageChange } = setup({ error: "No pudimos cargar esta página. Prueba de nuevo." });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("No pudimos cargar esta página. Prueba de nuevo.");
    expect(screen.getByRole("navigation")).toHaveAttribute("aria-describedby", alert.id);
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it("teclado y foco: los botones son nativos y el foco no se pierde al llegar a la última página", () => {
    const onPageChange = vi.fn();
    const { rerender } = render(<Pagination page={6} pageSize={50} total={340} onPageChange={onPageChange} />);
    const next = screen.getByRole("button", { name: "Siguiente" });
    expect(next.tagName).toBe("BUTTON");
    expect(next).toHaveAttribute("type", "button");
    next.focus();
    // Enter y Espacio en un <button> nativo disparan click; se simula el click que produce el navegador.
    fireEvent.click(next);
    expect(onPageChange).toHaveBeenCalledWith(7);
    rerender(<Pagination page={7} pageSize={50} total={340} onPageChange={onPageChange} />);
    const nextAfter = screen.getByRole("button", { name: "Siguiente" });
    expect(nextAfter).toHaveAttribute("aria-disabled", "true");
    // Con disabled nativo el navegador sacaría el foco al body; con aria-disabled se queda en el botón.
    expect(nextAfter).not.toBeDisabled();
    expect(document.activeElement).toBe(nextAfter);
  });

  it("nunca es primary y los íconos van ocultos al lector", () => {
    setup();
    for (const name of ["Anterior", "Siguiente"]) {
      const btn = screen.getByRole("button", { name });
      expect(btn.className).not.toMatch(/primary/);
      expect(btn.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(btn).toHaveClass("hit-target");
    }
  });

  it("los estilos solo usan tokens (sin px, hex ni colores funcionales fuera de la media query)", () => {
    const css = readFileSync("src/components/ds/Pagination.module.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch)\(/);
    expect(css.replace(/@media[^{]*\{/g, "")).not.toMatch(/\d+px/);
  });
});
