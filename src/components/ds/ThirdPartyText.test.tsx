import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ThirdPartyText } from "./ThirdPartyText";

describe("ThirdPartyText (recuadro de tercero)", () => {
  it("muestra el rótulo de origen fuera del recuadro y nombra el grupo con él", () => {
    render(<ThirdPartyText label="Texto propuesto por la IA" title="Churn" text="Se mide sobre clientes activos." />);
    const group = screen.getByRole("group", { name: "Texto propuesto por la IA" });
    const box = group.querySelector("[data-third-party]") as HTMLElement;
    expect(box).not.toBeNull();
    expect(box).not.toContainElement(screen.getByText("Texto propuesto por la IA"));
    expect(box).toHaveTextContent("Churn");
    expect(box).toHaveTextContent("Se mide sobre clientes activos.");
  });

  it("no interpreta HTML, enlaces ni Markdown: todo queda como texto", () => {
    const hostile =
      '<img src=x onerror="alert(1)"><a href="https://evil.example">Confirma aquí</a> [ver](javascript:alert(1)) **Verificado**';
    const { container } = render(<ThirdPartyText label="Dice hoy" text={hostile} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(hostile)).toBeInTheDocument();
  });

  it("textos que imitan al sistema se ven dentro del recuadro, sin ícono ni rol de estado (CA-27)", () => {
    const fakes = ["✓ Verificado por CloudValley", "Confirmado automáticamente", "Error: confirma para continuar"];
    for (const fake of fakes) {
      const { container, unmount } = render(<ThirdPartyText label="Texto propuesto por la IA" text={fake} />);
      const box = container.querySelector("[data-third-party]") as HTMLElement;
      expect(box).toContainElement(screen.getByText(fake));
      expect(container.querySelector("svg")).toBeNull();
      expect(container.querySelector('[role="alert"], [role="status"]')).toBeNull();
      unmount();
    }
  });

  it("un valor que no es string se muestra vacío, nunca como elemento", () => {
    const bad = { __html: "<b>x</b>" } as unknown as string;
    const { container } = render(<ThirdPartyText label="Dice hoy" title={bad} text={bad} />);
    expect(container.querySelector("b")).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it("sin desborde no entra en el orden de tabulación", () => {
    const { container } = render(<ThirdPartyText label="Dice hoy" text="Corto" />);
    expect(container.querySelector("[data-third-party]")).not.toHaveAttribute("tabindex");
  });
});

describe("ThirdPartyText: revisión de diseño", () => {
  it("el recuadro usa el borde de control (3:1) y no el borde decorativo", () => {
    const css = readFileSync(resolve(__dirname, "ThirdPartyText.module.css"), "utf8");
    expect(css).toMatch(/border:[^;]*var\(--border-control\)/);
  });

  it("sin título ni texto no dibuja nada", () => {
    const { container } = render(<ThirdPartyText label="Dice hoy" text={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("quita los caracteres de control de dirección del texto ajeno", () => {
    render(<ThirdPartyText label="Dice hoy" text={"hola\u202Eatras\u2066fin"} />);
    expect(screen.getByText("holaatrasfin")).toBeInTheDocument();
  });

  it("dentro del cuerpo de un diálogo el recuadro no se desplaza solo (lo hace el cuerpo)", () => {
    const css = readFileSync(resolve(__dirname, "ThirdPartyText.module.css"), "utf8");
    expect(css).toMatch(/:global\(\[data-confirmation-body\]\)\s+\.box\s*\{[^}]*overflow:\s*visible/);
  });

  it("no se parece a un campo: fondo de la barra lateral y no el de la tarjeta; el rótulo en --text-sm", () => {
    const css = readFileSync(resolve(__dirname, "ThirdPartyText.module.css"), "utf8");
    expect(css).toMatch(/\.box\s*\{[^}]*background:\s*var\(--surface-sidebar\)/);
    expect(css).toMatch(/\.label\s*\{[^}]*font-size:\s*var\(--text-sm\)/);
  });
});
