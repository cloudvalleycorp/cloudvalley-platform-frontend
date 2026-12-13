import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { KpiPickerDialog } from "@/components/metrics/KpiPickerDialog";
import type { MetricDef } from "@/lib/metrics";

describe("KpiPickerDialog", () => {
  it("usa la casilla del sistema (CheckboxBox, --checkbox-size) y no la de 16 px de ui/checkbox", () => {
    const metrics = [{ id: "m1", name: "MRR", unit: "USD", metric_class: "standard" }] as unknown as MetricDef[];
    render(<KpiPickerDialog open onOpenChange={vi.fn()} metrics={metrics} selectedIds={[]} defaultIds={[]} saving={false} onSave={vi.fn()} />);
    const box = screen.getByRole("checkbox");
    expect(box.className).toMatch(/box/); // Checkbox.module.css .box: ancho y alto var(--checkbox-size)
    expect(box.className).not.toMatch(/\bh-4\b/);
    expect(box.className).not.toMatch(/\bw-4\b/);
  });
});
