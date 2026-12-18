import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DataRoomGuide } from "@/components/dataRoom/DataRoomGuide";
import { CATALOG_DOCUMENTS } from "@/lib/dataRoomCatalog";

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

  // B1 de la revisión de diseño: las filas son CardRow del catálogo (con su padding y separador), bajo el título de la Card.
  it("usa el título y las filas de Card del design system", () => {
    render(<DataRoomGuide documents={[]} canUpload onUpload={vi.fn()} />);
    expect(screen.getByRole("heading", { level: 2, name: "Documentos que te va a pedir un fondo" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(6);
    expect(screen.getAllByRole("listitem")).toHaveLength(26);
  });

  // M4 de la revisión de diseño: lo subido antes de la guía no tiene catalog_key y la guía lo seguiría pidiendo.
  it("avisa que no hace falta volver a subir lo que ya está con otro nombre solo si hay algo así (M4 y N3)", () => {
    const line = "Si ya subiste alguno con otro nombre, no hace falta volver a subirlo.";
    const { rerender } = render(<DataRoomGuide documents={[]} canUpload onUpload={vi.fn()} />);
    expect(screen.queryByText(line)).not.toBeInTheDocument();
    rerender(<DataRoomGuide documents={[{ catalog_key: "pitch_deck", status: "uploaded" }, { catalog_key: null, status: "missing" }]} canUpload onUpload={vi.fn()} />);
    expect(screen.queryByText(line)).not.toBeInTheDocument();
    rerender(<DataRoomGuide documents={[{ catalog_key: null, status: "uploaded" }]} canUpload onUpload={vi.fn()} />);
    expect(screen.getByText(line)).toBeInTheDocument();
    const all = [...CATALOG_DOCUMENTS.map((d) => ({ catalog_key: d.key, status: "uploaded" })), { catalog_key: null, status: "uploaded" }];
    rerender(<DataRoomGuide documents={all} canUpload onUpload={vi.fn()} />);
    expect(screen.queryByText(line)).not.toBeInTheDocument();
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
