import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { BackLink } from "@/components/BackLink";

describe("BackLink", () => {
  it("muestra el foco con el token y el ícono usa los tokens de ícono, sin tamaños en línea", () => {
    render(<MemoryRouter><BackLink to="/x" label="Volver" /></MemoryRouter>);
    const link = screen.getByRole("link", { name: /Volver/ });
    expect(link.className).toContain("focus-visible:shadow-focus");
    const svg = link.querySelector("svg")!;
    expect(svg.getAttribute("class")).toMatch(/icon/); // tamaño y trazo vienen de --icon-sm y --icon-stroke en BackLink.module.css
    expect(svg.getAttribute("width")).not.toBe("14");
    expect(svg.getAttribute("stroke-width")).not.toBe("1.5");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
  });
});
