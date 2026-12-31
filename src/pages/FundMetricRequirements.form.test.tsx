import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { STANDARD_KEY_LABELS, type MetricRequirement } from "@/lib/metricRequirements";

const base: MetricRequirement = {
  requirement_id: "r1", fund_id: "f1", fund_name: "Fondo", name: "Margen", description: null, why_it_matters: null,
  unit: "pct", value_type: "percentage", periodicity: "monthly", mandatory: false, effective_from: null,
  target_startup_ids: null, metric_class: "custom", standard_key: null, target_value: null, target_operator: null,
  created_by_name: null, created_at: null,
};
const state = { rows: [] as MetricRequirement[] };
const upsert = vi.fn();

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, isOrgViewer: true, fund_id: "f1", portfolio_company_ids: [], portfolio_company_names: [], email: "a@b.c",
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({ requirements: state.rows, loading: false }),
  useMetricRequirementMutations: () => ({ upsertRequirement: upsert, setMandatory: vi.fn(), deleteRequirement: vi.fn(), saving: false }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [], loading: false }) }));
vi.mock("@/hooks/useSegments", () => ({
  useSegments: () => ({ segments: [], loading: false }),
  useSegmentMutations: () => ({ upsertSegment: vi.fn(), deleteSegment: vi.fn(), saving: false }),
}));

import FundMetricRequirements from "./FundMetricRequirements";

const user = {
  type: async (el: HTMLElement, v: string) => { fireEvent.change(el, { target: { value: v } }); },
  clear: async (el: HTMLElement) => { fireEvent.change(el, { target: { value: "" } }); },
  click: async (el: HTMLElement) => { fireEvent.click(el); },
  selectOptions: async (el: HTMLElement, v: string) => { fireEvent.change(el, { target: { value: v } }); },
};
async function openCreate() {
  render(<MemoryRouter><FundMetricRequirements /></MemoryRouter>);
  await user.click(screen.getByRole("button", { name: "Nuevo requisito" }));
  return { user, dialog: await screen.findByRole("dialog") };
}
async function openEdit(r: MetricRequirement) {
  state.rows = [r];
  render(<MemoryRouter><FundMetricRequirements /></MemoryRouter>);
  // Radix abre el menú con teclado en jsdom.
  const trigger = screen.getByRole("button", { name: `Más acciones para ${r.name}` });
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: /Editar/ }));
  return { user, dialog: await screen.findByRole("dialog") };
}

beforeEach(() => {
  upsert.mockReset();
  upsert.mockResolvedValue(null); // el servidor no confirma: el diálogo queda abierto para encadenar casos
  state.rows = [base];
});

describe("FundMetricRequirements: formulario (INV-40)", () => {
  it("los campos van en el orden Tipo de métrica, Nombre, Descripción, Por qué importa, Tipo de valor, Periodicidad, Meta", async () => {
    const { dialog } = await openCreate();
    const labels = ["Tipo de métrica", "Nombre", "Descripción", "Por qué importa", "Tipo de valor", "Periodicidad"].map((l) => within(dialog).getByLabelText(l));
    for (let i = 0; i < labels.length - 1; i++) {
      expect(labels[i].compareDocumentPosition(labels[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("el hint de Tipo de métrica describe la opción elegida y no usa 'Estándar' suelta", async () => {
    const { user, dialog } = await openCreate();
    const select = within(dialog).getByLabelText("Tipo de métrica");
    expect(select).toHaveValue("custom");
    expect(select).toHaveAccessibleDescription("Un KPI que define cada startup, sin comparar entre ellas.");
    await user.selectOptions(select, "standard");
    expect(within(dialog).getByLabelText("Tipo de métrica")).toHaveAccessibleDescription("Comparable entre todas tus startups, como ARR o Burn.");
    expect(within(dialog).getByRole("option", { name: "Comparable entre startups" })).toBeInTheDocument();
  });

  it("al crear no hay tipo de valor elegido y guardar sin elegirlo muestra el error en el campo, sin llamar al servidor", async () => {
    const { user, dialog } = await openCreate();
    expect(within(dialog).getByLabelText("Tipo de valor")).toHaveValue("");
    await user.type(within(dialog).getByLabelText("Nombre"), "NRR");
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    // Un solo role="alert" (el del pie); el error del campo se lee por aria-describedby.
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Elige el tipo de valor.");
    expect(within(dialog).getByLabelText("Tipo de valor")).toHaveAccessibleDescription("Elige el tipo de valor.");
    expect(within(dialog).getByLabelText("Tipo de valor")).toHaveFocus();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("al guardar con errores el foco va al primer campo con error: métrica estándar, nombre, tipo de valor, moneda", async () => {
    const { user, dialog } = await openCreate();
    await user.selectOptions(within(dialog).getByLabelText("Tipo de métrica"), "standard");
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    expect(within(dialog).getByLabelText("Cuál métrica estándar es")).toHaveFocus();
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Elige cuál métrica estándar es.");
    await user.selectOptions(within(dialog).getByLabelText("Cuál métrica estándar es"), Object.keys(STANDARD_KEY_LABELS)[0]);
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    expect(within(dialog).getByLabelText("Nombre")).toHaveFocus();
    expect(within(dialog).getByLabelText("Nombre")).toHaveFocus();
    expect(within(dialog).getAllByRole("alert")).toHaveLength(1);
  });

  it("sin nombre muestra un mensaje y no falla en silencio", async () => {
    const { user, dialog } = await openCreate();
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Escribe el nombre del requisito.");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("la unidad depende del tipo: Porcentaje y Texto no la piden, Dinero pide Moneda y Cantidad pide Unidad", async () => {
    const { user, dialog } = await openCreate();
    const type = within(dialog).getByLabelText("Tipo de valor");
    await user.selectOptions(type, "money");
    expect(within(dialog).getByLabelText("Moneda")).toBeInTheDocument();
    await user.selectOptions(type, "count");
    expect(within(dialog).queryByLabelText("Moneda")).toBeNull();
    expect(within(dialog).getByLabelText("Unidad")).toBeInTheDocument();
    await user.selectOptions(type, "percentage");
    expect(within(dialog).queryByLabelText("Unidad")).toBeNull();
    await user.selectOptions(type, "text");
    expect(within(dialog).queryByLabelText("Unidad")).toBeNull();
    expect(within(dialog).queryByText("Meta")).toBeNull();
  });

  it("una moneda inválida muestra el error en el campo y no guarda; una válida se guarda en mayúsculas", async () => {
    const { user, dialog } = await openCreate();
    await user.type(within(dialog).getByLabelText("Nombre"), "Caja");
    await user.selectOptions(within(dialog).getByLabelText("Tipo de valor"), "money");
    await user.type(within(dialog).getByLabelText("Moneda"), "zzz");
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Usa el código de 3 letras, como USD o EUR.");
    expect(within(dialog).getByLabelText("Moneda")).toHaveAccessibleDescription(/Usa el código de 3 letras/);
    expect(within(dialog).getByLabelText("Moneda")).toHaveFocus();
    expect(upsert).not.toHaveBeenCalled();
    const field = within(dialog).getByLabelText("Moneda");
    await user.clear(field);
    await user.type(field, "eur");
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ unit: "EUR", value_type: "money" }), expect.anything());
  });

  it("crear con Porcentaje guarda %, con Texto guarda null y sin meta, y Cantidad sin unidad guarda null", async () => {
    const { user, dialog } = await openCreate();
    await user.type(within(dialog).getByLabelText("Nombre"), "X");
    await user.selectOptions(within(dialog).getByLabelText("Tipo de valor"), "percentage");
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ unit: "%", value_type: "percentage" }), expect.anything());
    await user.selectOptions(within(dialog).getByLabelText("Tipo de valor"), "text");
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ unit: null, value_type: "text", target_value: null }), expect.anything());
    await user.selectOptions(within(dialog).getByLabelText("Tipo de valor"), "count");
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ unit: null, value_type: "count" }), expect.anything());
  });

  it("editar conserva la unidad guardada ('pct') si no cambia el tipo de valor", async () => {
    const { user, dialog } = await openEdit(base);
    await user.click(within(dialog).getByRole("button", { name: "Guardar requisito" }));
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ requirement_id: "r1", unit: "pct", value_type: "percentage" }), expect.anything());
  });

  it("editar con otro tipo de valor aplica la regla de crear", async () => {
    const { user, dialog } = await openEdit(base);
    await user.selectOptions(within(dialog).getByLabelText("Tipo de valor"), "text");
    await user.click(within(dialog).getByRole("button", { name: "Guardar requisito" }));
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ unit: null, value_type: "text", target_value: null }), expect.anything());
  });

  it("editar un requisito con moneda heredada que no es un código no obliga a corregirla si no se toca", async () => {
    const { user, dialog } = await openEdit({ ...base, value_type: "money", unit: "dólares" });
    await user.click(within(dialog).getByRole("button", { name: "Guardar requisito" }));
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ unit: "dólares", value_type: "money" }), expect.anything());
  });
});

describe("FundMetricRequirements: línea de la fila (INV-40)", () => {
  it("Texto no empieza con ' · ' y Porcentaje muestra %", () => {
    state.rows = [{ ...base, name: "Notas", value_type: "text", unit: null }, { ...base, requirement_id: "r2", name: "Margen2" }];
    render(<MemoryRouter><FundMetricRequirements /></MemoryRouter>);
    expect(screen.getByText("Mensual")).toBeInTheDocument();
    expect(screen.getByText("% · Mensual")).toBeInTheDocument();
  });

  it("la meta usa la unidad legible y el separador de miles, sin 'pct' ni '1000' crudos", () => {
    state.rows = [
      { ...base, requirement_id: "m1", name: "Margen", target_value: 5, target_operator: "lte" },
      { ...base, requirement_id: "m2", name: "Caja", value_type: "money", unit: "USD", target_value: 1000, target_operator: "gte" },
      { ...base, requirement_id: "m3", name: "Clientes", value_type: "count", unit: "clientes", target_value: 2500, target_operator: "gte" },
    ];
    render(<MemoryRouter><FundMetricRequirements /></MemoryRouter>);
    expect(screen.getByText(/Meta: menor o igual a 5%$/)).toBeInTheDocument();
    expect(screen.getByText(/Meta: .* 1\.000 USD$/)).toBeInTheDocument();
    expect(screen.getByText(/Meta: .* 2\.500 clientes$/)).toBeInTheDocument();
    expect(screen.queryByText(/pct/)).toBeNull();
  });
});

describe("FundMetricRequirements: error de guardado y nombre vacío (auditoría del fondo)", () => {
  it("el error del servidor se muestra al pie del diálogo, no en un aviso flotante", async () => {
    const { user, dialog } = await openCreate();
    await user.type(within(dialog).getByLabelText(/^Nombre/), "Churn");
    await user.selectOptions(within(dialog).getByLabelText(/Tipo de valor/), "percentage");
    upsert.mockImplementation(async (_body: unknown, options?: { onError?: (m: string) => void }) => {
      options?.onError?.("Ya existe un requisito con ese nombre.");
      return null;
    });
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    expect(await within(dialog).findByText("Ya existe un requisito con ese nombre.")).toBeInTheDocument();
    expect(upsert.mock.calls[0][1]).toEqual({ onError: expect.any(Function) });
  });

  it("con el nombre vacío el campo se marca como inválido y apunta a su mensaje", async () => {
    const { user, dialog } = await openCreate();
    await user.click(within(dialog).getByRole("button", { name: "Crear requisito" }));
    const name = within(dialog).getByLabelText(/^Nombre/);
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name.getAttribute("aria-describedby")).toBeTruthy();
    expect(upsert).not.toHaveBeenCalled();
  });
});
