import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CohortPicker } from "@/components/connections/CohortPicker";

describe("CohortPicker: crear en línea (AUD-547)", () => {
  it("avisa al padre mientras el panel 'Crear batch' está abierto y al cerrarlo", () => {
    const onCreatingChange = vi.fn();
    const { unmount } = render(
      <QueryClientProvider client={new QueryClient()}>
        <CohortPicker id="p" label="Batch" cohorts={[]} value="" onChange={vi.fn()} allowCreate onCreatingChange={onCreatingChange} />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Batch"), { target: { value: "__create__" } });
    expect(onCreatingChange).toHaveBeenLastCalledWith(true);
    fireEvent.change(screen.getByLabelText("Batch"), { target: { value: "" } });
    expect(onCreatingChange).toHaveBeenLastCalledWith(false);
    fireEvent.change(screen.getByLabelText("Batch"), { target: { value: "__create__" } });
    unmount();
    expect(onCreatingChange).toHaveBeenLastCalledWith(false);
  });
});
