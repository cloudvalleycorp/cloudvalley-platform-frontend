import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileStateMessage } from "@/lib/uploadValidation";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DocumentRow } from "@/components/dataRoom/DocumentRow";
import type { DataRoomDocument } from "@/lib/dataRoom";

const base = {
  id: "d1",
  folder_id: "f1",
  category: null,
  name: "Balance.pdf",
  status: "uploaded",
  file_url: null,
  task_id: null,
  task_title: null,
  is_public: true,
  verified_at: null,
  verified_by: null,
  created_at: "2026-11-01T00:00:00Z",
} as DataRoomDocument;

const renderRow = (doc: DataRoomDocument, canEdit = true, isOwner = false, companyId: string | null = null) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <DocumentRow
          doc={doc}
          tasks={[]}
          canEdit={canEdit}
          isOwner={isOwner}
          companyId={companyId}
          onOpen={vi.fn()}
          onUpload={vi.fn()}
          onDelete={vi.fn()}
          onLinkTask={vi.fn()}
          onTogglePrivacy={vi.fn()}
          onSetVerified={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("DocumentRow: file_state", () => {
  it("inconsistent muestra la nota y conserva la acción de reemplazar", () => {
    renderRow({ ...base, file_state: "inconsistent" });
    expect(screen.getByRole("status").textContent).toBe("Este archivo no está disponible por ahora. Avisa a la startup.");
    expect(screen.getByLabelText("Reemplazar documento")).toBeTruthy();
  });

  it("al dueño le dice que vuelva a subirlo", () => {
    expect(fileStateMessage("inconsistent", true)).toBe("Este archivo no está disponible por ahora. Vuelve a subirlo o escríbenos a team@cloudvalley.vc.");
  });

  it("unavailable muestra la nota de verificación (también del lado fondo)", () => {
    renderRow({ ...base, file_state: "unavailable" }, false);
    expect(screen.getByRole("status").textContent).toBe("No pudimos verificar este archivo ahora. Prueba de nuevo en unos minutos.");
  });

  it("con URL de lectura no hay nota", () => {
    renderRow({ ...base, file_url: "https://x/y.pdf" });
    expect(screen.queryByRole("status")).toBeNull();
  });
});

const withFile = { ...base, file_url: "https://example.com/a.pdf" } as DataRoomDocument;
const openMenu = () => {
  const t = screen.getByRole("button", { name: "Más acciones para Balance.pdf" });
  fireEvent.pointerDown(t, { button: 0, ctrlKey: false });
  fireEvent.keyDown(t, { key: "Enter" });
};
const menuNames = () => screen.queryAllByRole("menuitem").map((m) => m.textContent);

describe("DocumentRow: acciones por rol (INV-48 y FND-22)", () => {
  it("dueño: Abrir y Compartir visibles; menú con Descargar, Reemplazar, Marcar como revisado, Ver actividad y Eliminar", () => {
    renderRow(withFile, true, true, "c1");
    expect(screen.getByRole("button", { name: "Abrir Balance.pdf" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Compartir Balance.pdf/ })).toBeTruthy();
    openMenu();
    expect(menuNames()).toEqual(["Descargar", "Reemplazar", "Marcar como revisado", "Ver actividad", "Eliminar"]);
  });

  it("miembro: Abrir y menú con Descargar, Reemplazar y Eliminar", () => {
    renderRow(withFile, true, false, "c1");
    expect(screen.getByRole("button", { name: "Abrir Balance.pdf" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Compartir/ })).toBeNull();
    openMenu();
    expect(menuNames()).toEqual(["Descargar", "Reemplazar", "Eliminar"]);
  });

  it("fondo: Abrir y Descargar como íconos, sin menú", () => {
    renderRow(withFile, false);
    expect(screen.getByRole("button", { name: "Abrir Balance.pdf" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Descargar Balance.pdf" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Más acciones/ })).toBeNull();
  });

  it("falta el archivo: Subir visible y Eliminar como ícono, sin menú", () => {
    renderRow({ ...base, status: "missing" } as DataRoomDocument, true, true, "c1");
    expect(screen.getByRole("button", { name: "Subir documento: Balance.pdf" })).toBeTruthy();
    // Sin otra opción, no hay menú de una sola opción: Eliminar va como ícono.
    expect(screen.queryByRole("button", { name: /Más acciones/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Eliminar Balance.pdf" })).toBeTruthy();
  });

  it("cada ícono de acción tiene aria-label y title iguales", () => {
    renderRow(withFile, true, true, "c1");
    const iconOnly = screen.getAllByRole("button").filter((b) => !b.textContent?.trim());
    expect(iconOnly.length).toBeGreaterThanOrEqual(3);
    for (const b of iconOnly) expect(b.getAttribute("title")).toBe(b.getAttribute("aria-label"));
  });

  it("Compartir dice en su nombre cuando el documento es visible para todos", () => {
    renderRow({ ...base, is_public: true }, true, true, "c1");
    expect(screen.getByRole("button", { name: /Compartir Balance.pdf \(visible para todos los fondos conectados\)/ })).toBeTruthy();
  });
});

describe("DocumentRow: alineación (FND-22)", () => {
  it("el estado de compartido va en la línea de detalle, no entre los íconos de acción", () => {
    renderRow({ ...withFile, is_public: false, shared_connection_count: 2 } as DataRoomDocument, true, true, "c1");
    const badge = screen.getByText("Compartido (2)");
    expect(badge.closest("div")?.className).toContain("meta");
  });
});

describe("DocumentRow: rótulo de compartido (FND-24)", () => {
  const priv = { ...base, is_public: false } as DataRoomDocument;

  it("miembro: carpeta compartida y sin shares directos dice Compartido por carpeta, nunca Privado", () => {
    renderRow({ ...priv, shared_connection_count: 0, shared_via_folder: true }, true, false, "c1");
    expect(screen.getByText("Compartido por carpeta")).toBeTruthy();
    expect(screen.queryByText("Privado")).toBeNull();
  });

  it("miembro: Privado solo cuando el servidor afirma shared_via_folder false", () => {
    renderRow({ ...priv, shared_connection_count: 0, shared_via_folder: false }, true, false, "c1");
    expect(screen.getByText("Privado")).toBeTruthy();
  });

  it("miembro: si el campo falta no afirma privacidad", () => {
    renderRow({ ...priv, shared_connection_count: 0 }, true, false, "c1");
    expect(screen.queryByText("Privado")).toBeNull();
    expect(screen.queryByText(/Compartido/)).toBeNull();
  });

  it("miembro: los shares directos ganan sobre la carpeta, y Visible sobre todo", () => {
    const { unmount } = renderRow({ ...priv, shared_connection_count: 2, shared_via_folder: true }, true, false, "c1");
    expect(screen.getByText("Compartido (2)")).toBeTruthy();
    unmount();
    renderRow({ ...priv, is_public: true, shared_via_folder: false }, true, false, "c1");
    expect(screen.getByText("Visible")).toBeTruthy();
  });

  it("dueño: una sola regla que el miembro: carpeta, Privado afirmado por el servidor, y sin rótulo si no se sabe", () => {
    const { unmount } = renderRow({ ...priv, shared_via_folder: true }, true, true, "c1");
    expect(screen.getByText("Compartido por carpeta")).toBeTruthy();
    unmount();
    const second = renderRow({ ...priv, shared_via_folder: false }, true, true, "c1");
    expect(screen.getByText("Privado")).toBeTruthy();
    second.unmount();
    renderRow(priv, true, true, "c1");
    expect(screen.queryByText(/Compartido|Privado/)).toBeNull();
  });

  it("dueño: ve Visible y Compartido (n), igual que lo cuenta el resumen, y Privado solo si el servidor lo afirma", () => {
    const { unmount } = renderRow({ ...priv, is_public: true, shared_via_folder: false }, true, true, "c1");
    expect(screen.getByText("Visible")).toBeTruthy();
    unmount();
    renderRow({ ...priv, shared_connection_count: 2, shared_via_folder: false }, true, true, "c1");
    expect(screen.getByText("Compartido (2)")).toBeTruthy();
  });

  it("un documento por subir (missing) no se rotula por carpeta ni como Privado", () => {
    const { unmount } = renderRow({ ...priv, status: "missing", shared_via_folder: true } as DataRoomDocument, true, true, "c1");
    expect(screen.queryByText("Compartido por carpeta")).toBeNull();
    unmount();
    renderRow({ ...priv, status: "missing", shared_via_folder: false } as DataRoomDocument, true, false, "c1");
    expect(screen.queryByText("Privado")).toBeNull();
  });

  it("fondo (solo lectura): nunca ve Privado", () => {
    renderRow({ ...priv, shared_via_folder: false }, false);
    expect(screen.queryByText("Privado")).toBeNull();
    expect(screen.getByText(/Compartido con el fondo/)).toBeTruthy();
  });
});

const css = readFileSync(resolve(process.cwd(), "src/components/dataRoom/dataRoom.module.css"), "utf8");
// jsdom no calcula layout: se comprueba la regla que alinea; la medida en px se hizo en navegador.
const rule = (selector: string) => css.split("}").find((b) => b.split("{")[0].trim().endsWith(selector))?.split("{")[1] ?? "";

describe("DocumentRow: badge de estado y Eliminar discreto", () => {
  it("el badge y el nombre arrancan arriba, con margen de token para la primera línea", () => {
    expect(rule(".docStatus")).toContain("align-self: flex-start");
    expect(rule(".docStatus + .text")).toContain("align-self: flex-start");
    expect(rule(".docStatus + .text")).toContain("padding-top: var(--space-1)");
  });

  it("Eliminar de un documento faltante es ghost y toma el color de peligro solo en hover y foco", () => {
    renderRow({ ...base, status: "missing" } as DataRoomDocument, true, true, "c1");
    const del = screen.getByRole("button", { name: "Eliminar Balance.pdf" });
    expect(del.className).toContain("ghost");
    expect(del.className).not.toContain("danger");
    expect(del.className).toContain("deleteQuiet");
    expect(del.className).toContain("hit-target");
    expect(del.getAttribute("title")).toBe("Eliminar Balance.pdf");
    expect(css).toMatch(/\.deleteQuiet:hover,\s*\.docActions \.deleteQuiet:focus-visible\s*\{\s*color: var\(--danger\);/);
  });
});

describe("DocumentRow: Revisado (D204)", () => {
  // El año se omite solo si la fecha es del año en curso: se fija el reloj para que la prueba no dependa del día en que corre.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
  });
  afterAll(() => {
    vi.useRealTimers();
  });
  const reviewed = { ...withFile, status: "verified", verified_at: "2026-11-05T12:00:00Z" } as DataRoomDocument;
  const line = (re: RegExp) => screen.queryByText(re);

  it("dueño, miembro y fondo ven la línea con el texto de su rol", () => {
    const o = renderRow(reviewed, true, true, "c1");
    expect(line(/^Revisado el 5 nov/)).not.toBeNull();
    o.unmount();
    const m = renderRow(reviewed, true, false, "c1");
    expect(line(/^Revisado el 5 nov/)).not.toBeNull();
    m.unmount();
    renderRow(reviewed, false);
    expect(line(/^Revisado por la startup el 5 nov/)).not.toBeNull();
    expect(line(/^Revisado el /)).toBeNull();
  });

  it("subido con verified_at viejo no muestra la línea", () => {
    renderRow({ ...withFile, status: "uploaded", verified_at: "2026-11-05T12:00:00Z" } as DataRoomDocument, true, true, "c1");
    expect(line(/Revisado/)).toBeNull();
  });

  it.each([null, "no-es-fecha"])("revisado con verified_at %s no muestra la línea y el badge dice Revisado", (v) => {
    renderRow({ ...reviewed, verified_at: v } as DataRoomDocument);
    expect(line(/^Revisado (el|por)/)).toBeNull();
    expect(screen.getByText("Revisado")).toBeTruthy();
  });

  it("dueño con documento revisado ve Quitar revisado; el miembro no ve ninguna acción", () => {
    const o = renderRow(reviewed, true, true, "c1");
    openMenu();
    expect(menuNames()).toContain("Quitar revisado");
    o.unmount();
    renderRow(reviewed, true, false, "c1");
    openMenu();
    expect(menuNames()).not.toContain("Quitar revisado");
    expect(menuNames()).not.toContain("Marcar como revisado");
  });
});
