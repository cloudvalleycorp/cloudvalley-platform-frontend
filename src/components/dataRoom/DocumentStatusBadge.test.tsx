import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { DocumentStatusBadge } from "@/components/dataRoom/DocumentStatusBadge";

// Variantes del Badge se distinguen por la clase del módulo CSS (contiene el nombre de la variante).
const cls = (text: string) => screen.getByText(text).parentElement!.className;

describe("DocumentStatusBadge (INV-49)", () => {
  it("Subido es un estado normal: neutral, sin ícono de advertencia", () => {
    const { container } = render(<DocumentStatusBadge status="uploaded" />);
    expect(cls("Subido")).toMatch(/neutral/);
    expect(cls("Subido")).not.toMatch(/warning/);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("Falta va en warning y no se ve igual que Subido", () => {
    render(
      <>
        <DocumentStatusBadge status="missing" />
        <DocumentStatusBadge status="uploaded" />
      </>,
    );
    expect(cls("Falta")).toMatch(/warning/);
    expect(cls("Falta")).not.toBe(cls("Subido"));
  });

  it("Verificado sigue en éxito, con ícono y texto", () => {
    const { container } = render(<DocumentStatusBadge status="verified" />);
    expect(cls("Verificado")).toMatch(/success/);
    expect(container.querySelector("svg")).not.toBeNull();
  });
});
