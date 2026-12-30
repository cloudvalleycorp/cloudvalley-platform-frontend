import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SegmentFilterSelect } from "./SegmentFilterSelect";

describe("AUD-063: si falla la lectura de segmentos, el filtro no desaparece sin avisar", () => {
  it("con failed muestra el aviso y Reintentar; sin failed y sin segmentos no muestra nada", () => {
    const onRetry = vi.fn();
    const { container, rerender } = render(<SegmentFilterSelect segments={[]} value={undefined} onChange={() => {}} failed onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar los segmentos.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(<SegmentFilterSelect segments={[]} value={undefined} onChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
