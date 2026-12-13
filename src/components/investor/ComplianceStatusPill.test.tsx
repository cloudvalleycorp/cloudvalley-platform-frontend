import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ComplianceStatusPill } from "@/components/investor/ComplianceStatusPill";

describe("ComplianceStatusPill", () => {
  it("el fondo ve 'Pendiente de la startup' cuando no hay vínculo", () => {
    render(<ComplianceStatusPill status="unfulfilled" audience="fund" />);
    expect(screen.getByText("Pendiente de la startup")).toBeInTheDocument();
  });
  it("el founder conserva 'Sin vincular'", () => {
    render(<ComplianceStatusPill status="unfulfilled" />);
    expect(screen.getByText("Sin vincular")).toBeInTheDocument();
  });
  it("el rótulo del fondo no cambia los demás estados", () => {
    render(<ComplianceStatusPill status="ok" audience="fund" />);
    expect(screen.getByText("Al día")).toBeInTheDocument();
  });
});
