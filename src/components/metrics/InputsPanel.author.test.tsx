import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { InputsPanel } from "@/components/metrics/InputsPanel";
import type { MetricDef } from "@/lib/metrics";
import { authorName } from "@/lib/recordHistory";

const cac = { id: "cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", unit: "USD", source: null, source_connection_id: null } as unknown as MetricDef;
const base = { origin: "manual", submitted_by_user_id: "u9", submitted_at: "2026-10-30T15:00:00Z" };

function setup(recordMeta: Record<string, unknown>, memberName: (id: string | null) => string | null = () => null) {
  render(
    <MemoryRouter>
      <InputsPanel
        inputs={[cac]}
        values={{ cac: 1000 }}
        numberFormat="es"
        period="2026-10"
        onSubmit={vi.fn()}
        onInfo={vi.fn()}
        recordIds={{ cac: "rec-1" }}
        currencies={{ cac: "USD" }}
        periodLabel="oct 2026"
        timezone="America/Argentina/Buenos_Aires"
        memberName={memberName}
        recordMeta={{ cac: recordMeta } as never}
      />
    </MemoryRouter>,
  );
}

describe("InputsPanel: nombre de quien cargó, que manda el servidor", () => {
  it("miembro activo: usa el nombre del servidor aunque la lista de usuarios no lo traiga", () => {
    setup({ ...base, submitted_by_name: "Mario" });
    expect(screen.getByText("Cargado a mano por Mario el 30 de octubre de 2026")).toBeInTheDocument();
  });
  it("miembro eliminado: dice Persona eliminada", () => {
    setup({ ...base, submitted_by_name: "Persona eliminada" });
    expect(screen.getByText(/Cargado a mano por Persona eliminada el/)).toBeInTheDocument();
  });
  it("miembro inactivo: el nombre que mande el servidor", () => {
    setup({ ...base, submitted_by_name: "Ana Inactiva" }, () => null);
    expect(screen.getByText(/Cargado a mano por Ana Inactiva el/)).toBeInTheDocument();
  });
  it("la corrección también usa el nombre del servidor", () => {
    setup({ ...base, submitted_by_name: "Mario", edited_by_user_id: "u8", edited_by_name: "Lucia", edited_at: "2026-11-02T15:00:00Z" });
    expect(screen.getByText("Corregido por Lucia el 2 de noviembre de 2026")).toBeInTheDocument();
  });
  it("con la lista de usuarios fallando (sin nombre local) y nombre del servidor, se ve el nombre", () => {
    setup({ ...base, submitted_by_name: "Mario" }, () => null);
    expect(screen.queryByText(/Un miembro del equipo/)).toBeNull();
  });
  it("sin nombre del servidor usa la lista de usuarios y, si tampoco, 'Un miembro del equipo'", () => {
    setup({ ...base }, (id) => (id === "u9" ? "Sofia" : null));
    expect(screen.getByText(/Cargado a mano por Sofia el/)).toBeInTheDocument();
  });
  it("sin ningún nombre queda el texto neutro", () => {
    setup({ ...base, submitted_by_name: null });
    expect(screen.getByText(/Cargado a mano por Un miembro del equipo el/)).toBeInTheDocument();
  });
  it("servidor sin nombre y lista de usuarios con un correo como nombre: texto neutro", () => {
    setup({ ...base, edited_by_user_id: "u9", edited_at: "2026-11-02T15:00:00Z" }, (id) => authorName(id === "u9" ? "diego@example.test" : null));
    expect(document.body.textContent).not.toContain("@");
    expect(screen.getByText(/Cargado a mano por Un miembro del equipo el/)).toBeInTheDocument();
    expect(screen.getByText(/Corregido por Un miembro del equipo el/)).toBeInTheDocument();
  });
  it("nunca muestra un correo como nombre", () => {
    setup({ ...base, submitted_by_name: "mario@empresa.com" });
    expect(document.body.textContent).not.toContain("@");
    expect(screen.getByText(/Un miembro del equipo/)).toBeInTheDocument();
  });
});

describe("InputsPanel: línea de origen con IA", () => {
  const ai = { ...base, origin: "mcp" };
  it("origin mcp: Cargado desde una IA por el nombre y la fecha", () => {
    setup({ ...ai, submitted_by_name: "Mario" });
    expect(screen.getByText("Cargado desde una IA por Mario el 30 de octubre de 2026")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Cargado a mano/);
  });
  it("autor sin resolver: no nombra a nadie", () => {
    setup({ ...ai });
    expect(screen.getByText("Cargado desde una IA el 30 de octubre de 2026")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Un miembro del equipo/);
  });
  it("cuenta eliminada: lo cargado con IA se queda y la línea no dice quién lo cargó", () => {
    setup({ ...ai, submitted_by_name: "Persona eliminada" });
    expect(screen.getByText("Cargado desde una IA el 30 de octubre de 2026")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Persona eliminada/);
  });
  it("cuenta eliminada con nombre local en la lista: tampoco la nombra", () => {
    setup({ ...ai }, () => "Persona eliminada");
    expect(screen.getByText("Cargado desde una IA el 30 de octubre de 2026")).toBeInTheDocument();
  });
  it("con corrección se oculta la línea de IA y queda Corregido", () => {
    setup({ ...ai, submitted_by_name: "Mario", edited_by_user_id: "u8", edited_by_name: "Lucia", edited_at: "2026-11-02T15:00:00Z" });
    expect(screen.queryByText(/Cargado desde una IA/)).toBeNull();
    expect(screen.getByText("Corregido por Lucia el 2 de noviembre de 2026")).toBeInTheDocument();
  });
  it("origen nulo o desconocido: ninguna línea, nunca Cargado a mano", () => {
    setup({ ...base, origin: null, submitted_by_name: "Mario" });
    expect(document.body.textContent).not.toMatch(/Cargado a mano|Cargado desde una IA/);
  });
  it("origen desconocido: ninguna línea", () => {
    setup({ ...base, origin: "algo_nuevo", submitted_by_name: "Mario" });
    expect(document.body.textContent).not.toMatch(/Cargado a mano|Cargado desde una IA/);
  });
});
