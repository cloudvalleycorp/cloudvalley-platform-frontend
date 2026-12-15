import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { SheetsGate } from "@/components/SheetsGate";

const flag = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/features", async (orig) => ({
  ...(await orig<typeof import("@/lib/features")>()),
  get SHEETS_VISIBLE() {
    return flag.on;
  },
}));

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

const open = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Where />
      <Routes>
        <Route path="/growth-tracker/sheets" element={<SheetsGate><p>pantalla de planillas</p></SheetsGate>} />
        <Route path="/metrics" element={<p>metricas</p>} />
      </Routes>
    </MemoryRouter>
  );

describe("SheetsGate", () => {
  it("apagado, un enlace viejo a planillas lleva a /metrics", () => {
    flag.on = false;
    open("/growth-tracker/sheets?connection_id=x");
    expect(screen.getByText("metricas")).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/metrics");
    expect(screen.queryByText("pantalla de planillas")).not.toBeInTheDocument();
  });

  it("encendido, muestra la pantalla", () => {
    flag.on = true;
    open("/growth-tracker/sheets");
    expect(screen.getByText("pantalla de planillas")).toBeInTheDocument();
  });
});
