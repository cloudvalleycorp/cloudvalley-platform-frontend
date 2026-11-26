import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { UsageMeter } from "@/components/plan/UsageMeter";
import { usageLevel } from "@/lib/usage";
import { formatBytes } from "@/lib/bytes";

const meter = (props: Partial<React.ComponentProps<typeof UsageMeter>>) =>
  render(<UsageMeter label="Consultas" summary="Resumen" data-testid="m" {...props} />);

describe("usageLevel: solo con cifras del servidor", () => {
  it("clasifica normal, cerca (80% o más), agotado, no configurado y desconocido", () => {
    expect(usageLevel({ used: 79, limit: 100 })).toBe("normal");
    expect(usageLevel({ used: 80, limit: 100 })).toBe("near");
    expect(usageLevel({ used: 100, limit: 100 })).toBe("exhausted");
    expect(usageLevel({ used: 120, limit: 100 })).toBe("exhausted");
    expect(usageLevel({ used: 0, limit: 0 })).toBe("exhausted");
    expect(usageLevel({ used: 0, limit: null, notConfigured: true })).toBe("not_configured");
    expect(usageLevel({ used: null, limit: null })).toBe("unknown");
    expect(usageLevel({ used: undefined, limit: 10 })).toBe("unknown");
    expect(usageLevel({ used: -1, limit: 10 })).toBe("unknown");
  });
});

describe("UsageMeter", () => {
  it("normal: barra con role progressbar, valores y nombre accesible, sin estado de alerta", () => {
    meter({ used: 25, limit: 100, label: "Usaste 25 de 100 consultas" });
    const bar = screen.getByRole("progressbar", { name: "Usaste 25 de 100 consultas" });
    expect(bar).toHaveAttribute("aria-valuenow", "25");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuetext", "25 de 100");
    expect(screen.getByTestId("m")).toHaveAttribute("data-level", "normal");
    expect(screen.queryByText("Cerca del límite")).not.toBeInTheDocument();
  });

  it("cerca del límite: lo dice con texto (no solo color) y sin alarma", () => {
    meter({ used: 85, limit: 100 });
    expect(screen.getByText("Cerca del límite")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "85 de 100. Cerca del límite");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByTestId("m").innerHTML).not.toMatch(/destructive/);
  });

  it("agotado: barra llena y estado en texto", () => {
    meter({ used: 100, limit: 100 });
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByText("Agotado")).toBeInTheDocument();
  });

  it("no configurado y desconocido: sin barra y sin cifras inventadas", () => {
    const { unmount } = meter({ notConfigured: true });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByTestId("m")).toHaveAttribute("data-level", "not_configured");
    unmount();
    meter({ used: null, limit: null });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByTestId("m")).toHaveAttribute("data-level", "unknown");
  });

  it("usa el formato de cifras que se le da para el lector de pantalla", () => {
    meter({ used: 1024 ** 3, limit: 2 * 1024 ** 3, formatValue: formatBytes });
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "1,0 GB de 2,0 GB");
  });

  it("la versión compacta conserva la barra accesible", () => {
    meter({ used: 1, limit: 10, compact: true });
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });
});

describe("formatBytes", () => {
  it("una sola función: GB con un decimal y coma", () => {
    expect(formatBytes(1073741824)).toBe("1,0 GB");
    expect(formatBytes(1.5 * 1024 ** 3)).toBe("1,5 GB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5,0 MB");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(null)).toBe("");
    expect(formatBytes(-1)).toBe("");
  });
});
