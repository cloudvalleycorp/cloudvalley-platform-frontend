import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { LegacyUrlGate } from "@/components/LegacyUrlGate";

function Where() {
  const l = useLocation();
  return <p data-testid="where">{`${l.pathname}${l.search}${l.hash}`}</p>;
}

describe("LegacyUrlGate", () => {
  it("reescribe una URL vieja al nombre nuevo antes de mostrar la pantalla", () => {
    render(
      <MemoryRouter initialEntries={["/onboarding?paso=2&next=%2Fdashboard#x"]}>
        <LegacyUrlGate>
          <Where />
        </LegacyUrlGate>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("where").textContent).toBe("/onboarding?step=2&next=%2Fdashboard#x");
  });

  it("deja pasar una URL nueva sin tocarla", () => {
    render(
      <MemoryRouter initialEntries={["/metrics?tab=explorer"]}>
        <LegacyUrlGate>
          <Where />
        </LegacyUrlGate>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("where").textContent).toBe("/metrics?tab=explorer");
  });

  it("un pathname que empieza con // no se reescribe ni lanza", () => {
    expect(() =>
      render(
        <MemoryRouter initialEntries={["//evil.com?paso=1"]}>
          <LegacyUrlGate>
            <Where />
          </LegacyUrlGate>
        </MemoryRouter>,
      ),
    ).not.toThrow();
    expect(screen.getByTestId("where").textContent).toBe("//evil.com?paso=1");
  });
});
