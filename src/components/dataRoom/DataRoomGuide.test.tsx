import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DataRoomGuide } from "@/components/dataRoom/DataRoomGuide";

describe("DataRoomGuide", () => {
  it("cuenta los críticos subidos y saca de la lista lo ya subido", () => {
    render(
      <DataRoomGuide
        documents={[{ catalog_key: "pitch_deck", status: "uploaded" }, { catalog_key: "one_pager", status: "missing" }]}
        canUpload
        onUpload={vi.fn()}
      />,
    );
    expect(screen.getByText("1 de 11 críticos subidos")).toBeInTheDocument();
    expect(screen.queryByText("Pitch deck")).toBeNull();
    expect(screen.getByText("Executive one-pager")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Subir / })).toHaveLength(25);
  });

  it("al apretar Subir entrega el ítem del catálogo", () => {
    const onUpload = vi.fn();
    render(<DataRoomGuide documents={[]} canUpload onUpload={onUpload} />);
    fireEvent.click(screen.getByRole("button", { name: "Subir Bylaws" }));
    expect(onUpload).toHaveBeenCalledWith(expect.objectContaining({ key: "bylaws", category: "corporate" }));
  });

  it("en solo lectura muestra la guía sin botones de subir", () => {
    render(<DataRoomGuide documents={[]} canUpload={false} onUpload={vi.fn()} />);
    expect(screen.getByText("0 de 11 críticos subidos")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^Subir / })).toHaveLength(0);
  });

  it("muestra el equivalente de LatAm en la línea del documento, no en un tooltip", () => {
    render(<DataRoomGuide documents={[]} canUpload onUpload={vi.fn()} />);
    expect(screen.getByText(/En Argentina: CUIT/)).toBeInTheDocument();
  });
});
