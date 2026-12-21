import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { RecordHistoryDialog } from "@/components/metrics/RecordHistoryDialog";
import { authorName, type HistoryEntry } from "@/lib/recordHistory";

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));

const update: HistoryEntry = { audit_id: "a2", action: "update", at: "2026-10-30T15:00:00Z", by_user_id: "u1", reason: "typo", previous_value: 1000, new_value: 1200 };
const older: HistoryEntry = { audit_id: "a1", action: "delete", at: "2026-10-01T15:00:00Z", by_user_id: "u-desconocido", reason: null, previous_value: 900, new_value: null };

function setup(over: Partial<React.ComponentProps<typeof RecordHistoryDialog>> = {}) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    companyId: "c1",
    recordId: "r1",
    label: "CAC de oct 2026",
    numberFormat: "es" as const,
    valueType: "money",
    currency: "USD",
    timezone: "America/Argentina/Buenos_Aires",
    canUndo: true,
    memberName: (id: string | null) => (id === "u1" ? "Mario" : null),
    onUndone: vi.fn().mockResolvedValue(true),
    ...over,
  };
  render(<RecordHistoryDialog {...props} />);
  return props;
}

function mockFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation((u, i) => handler(String(u), i as RequestInit | undefined));
}

afterEach(() => vi.restoreAllMocks());

describe("RecordHistoryDialog", () => {
  it("muestra carga y luego los cambios del más nuevo al más viejo con antes, después, quién, cuándo y motivo, sin ids", async () => {
    mockFetch(() => json(200, { history: [update, older] }));
    setup();
    expect(screen.getByRole("status")).toBeInTheDocument();
    await screen.findByText(/Mario/);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText(/USD 1\.000/)).toBeInTheDocument();
    expect(within(items[0]).getByText(/USD 1\.200/)).toBeInTheDocument();
    expect(within(items[0]).getByText(/30 de octubre de 2026/)).toBeInTheDocument();
    expect(within(items[0]).getByText(/typo/)).toBeInTheDocument();
    expect(within(items[1]).getByText(/Eliminado/)).toBeInTheDocument();
    expect(within(items[1]).getByText(/Un miembro del equipo/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("u-desconocido");
    expect(document.body.textContent).not.toContain("u1");
  });

  it("sin cambios muestra el estado vacío", async () => {
    mockFetch(() => json(200, { history: [] }));
    setup();
    expect(await screen.findByText("Este valor no tiene cambios")).toBeInTheDocument();
  });

  it("si falla la carga muestra el error y Reintentar vuelve a pedir", async () => {
    let calls = 0;
    mockFetch(() => (++calls === 1 ? json(500, {}) : json(200, { history: [update] })));
    setup();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText(/Mario/);
    expect(calls).toBe(2);
  });

  it("deshacer abre la confirmación con el efecto y no llama al servidor hasta confirmar (2 clics)", async () => {
    const spy = mockFetch((url) => (url.includes("undo-record-change") ? json(200, { record_id: "r1", audit_id: "x", notes: [] }) : json(200, { history: [update] })));
    setup();
    await screen.findByText(/Mario/);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(screen.getByText(/Vuelves el CAC de oct 2026 a USD 1\.000\. Los reportes compartidos «Con datos actualizados» muestran el valor corregido; los compartidos «Como lo enviaste», no\./)).toBeInTheDocument();
    expect(spy.mock.calls.some(([u]) => String(u).includes("undo-record-change"))).toBe(false);
    expect(screen.queryByText(/Volviste/)).toBeNull();
  });

  it("el resultado se dice solo después de la respuesta del servidor y de recargar el valor", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let undone = false;
    mockFetch(async (url) => {
      if (url.includes("undo-record-change")) {
        await gate;
        undone = true;
        return new Response(JSON.stringify({ record_id: "r1", audit_id: "x", notes: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({ history: undone ? [{ ...update, audit_id: "a3", action: "undo", previous_value: 1200, new_value: 1000 }, update] : [update] }),
        { status: 200 },
      );
    });
    const p = setup();
    await screen.findByText(/Mario/);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    fireEvent.click(screen.getByRole("button", { name: "Volver al valor anterior" }));
    expect(screen.queryByText(/Volviste/)).toBeNull();
    release();
    await screen.findByText(/Volviste el CAC de oct 2026 a USD 1\.000/);
    expect(p.onUndone).toHaveBeenCalledTimes(1);
  });

  it("un 409 muestra el texto de recargar y no dice que se deshizo", async () => {
    mockFetch((url) => (url.includes("undo-record-change") ? json(409, { error: "changed_since", message: "El valor cambió." }) : json(200, { history: [update] })));
    const p = setup();
    await screen.findByText(/Mario/);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    fireEvent.click(screen.getByRole("button", { name: "Volver al valor anterior" }));
    expect(await screen.findByText(/Este valor cambió después\. Recarga para ver el estado actual\./)).toBeInTheDocument();
    expect(screen.queryByText(/Volviste/)).toBeNull();
    expect(p.onUndone).not.toHaveBeenCalled();
  });

  it("un miembro que no es dueño ve Deshacer deshabilitado con el motivo", async () => {
    mockFetch(() => json(200, { history: [update] }));
    setup({ canUndo: false });
    await screen.findByText(/Mario/);
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeDisabled();
    expect(screen.getByText("Solo el dueño puede deshacer")).toBeInTheDocument();
  });

  it("un miembro con permiso solo deshace sus propias correcciones", async () => {
    mockFetch(() => json(200, { history: [update] }));
    setup({ canUndo: true, undoOnlyBy: "u9" });
    await screen.findByText(/Mario/);
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeDisabled();
    expect(screen.getByText("Solo puedes deshacer tus propias correcciones.")).toBeInTheDocument();
  });

  it("un miembro con permiso deshace la corrección que hizo él", async () => {
    mockFetch(() => json(200, { history: [update] }));
    setup({ canUndo: true, undoOnlyBy: "u1" });
    await screen.findByText(/Mario/);
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeEnabled();
  });

  it("un deshacer no se deshace: sin botón si la última entrada es un deshacer", async () => {
    mockFetch(() => json(200, { history: [{ ...update, audit_id: "a3", action: "undo" }, update] }));
    setup();
    await screen.findAllByRole("listitem");
    expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
  });

  it("deshacer un borrado confirma que el valor vuelve", async () => {
    mockFetch(() => json(200, { history: [{ ...older, by_user_id: "u1" }] }));
    setup();
    await screen.findByText(/Mario/);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(screen.getByText(/Vuelves el CAC de oct 2026 a USD 900\./)).toBeInTheDocument();
  });

  it("usa by_name del servidor (también eliminada o inactiva) y nunca un correo", async () => {
    mockFetch(() =>
      json(200, { history: [
        { ...update, by_user_id: "u7", by_name: "Persona eliminada" },
        { ...older, audit_id: "a0", by_user_id: "u8", by_name: "Ana Inactiva" },
        { ...older, audit_id: "a00", at: "2026-09-01T15:00:00Z", by_user_id: "u6", by_name: "x@y.com" },
      ] }),
    );
    setup({ memberName: () => null });
    await screen.findByText(/Persona eliminada/);
    expect(screen.getByText(/Por Ana Inactiva/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("@");
    expect(screen.getByText(/Por Un miembro del equipo/)).toBeInTheDocument();
  });

  it("sin by_name y con un correo como nombre en la lista de usuarios: texto neutro", async () => {
    mockFetch(() => json(200, { history: [update] }));
    setup({ memberName: (id) => authorName(id === "u1" ? "diego@example.test" : null) });
    await screen.findByText(/Por Un miembro del equipo/);
    expect(document.body.textContent).not.toContain("@");
  });

  it("cada entrada lleva un encabezado y la fecha en un elemento time", async () => {
    mockFetch(() => json(200, { history: [update] }));
    setup();
    await screen.findByText(/Mario/);
    expect(screen.getByRole("heading", { level: 3, name: "Corregido" })).toBeInTheDocument();
    expect(document.querySelector("time")?.getAttribute("datetime")).toBe(update.at);
  });

  it("una acción desconocida se muestra neutra y no se puede deshacer", async () => {
    mockFetch(() => json(200, { history: [{ ...update, action: "merge" }] }));
    setup();
    expect(await screen.findByRole("heading", { level: 3, name: "Cambio" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
  });

  it("el doble clic en confirmar manda un solo deshacer", async () => {
    const spy = mockFetch((url) => (url.includes("undo-record-change") ? json(200, { record_id: "r1", audit_id: "x", notes: [] }) : json(200, { history: [update] })));
    setup();
    await screen.findByText(/Mario/);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    const confirm = screen.getByRole("button", { name: "Volver al valor anterior" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await screen.findByText(/Volviste/);
    expect(spy.mock.calls.filter(([u]) => String(u).includes("undo-record-change"))).toHaveLength(1);
  });

  it("si falla la recarga tras un deshacer exitoso se mantiene el resultado y el error va aparte con Reintentar, sin Cargando", async () => {
    let historyCalls = 0;
    mockFetch((url) => {
      if (url.includes("undo-record-change")) return json(200, { record_id: "r1", audit_id: "x", notes: [] });
      return ++historyCalls === 1 ? json(200, { history: [update] }) : json(500, {});
    });
    setup();
    await screen.findByText(/Mario/);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    fireEvent.click(screen.getByRole("button", { name: "Volver al valor anterior" }));
    expect(await screen.findByText(/Volviste el CAC de oct 2026 a USD 1\.000/)).toBeInTheDocument();
    expect(await screen.findByText(/No pudimos actualizar el historial/)).toBeInTheDocument();
    expect(screen.getByText(/Volviste/)).toBeInTheDocument();
    expect(screen.queryByText(/Cargando/)).toBeNull();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});

describe("RecordHistoryDialog: qué se recalcula al deshacer (H-4)", () => {
  async function openConfirm(affected?: string[]) {
    mockFetch(() => json(200, { history: [update] }));
    setup(affected ? { affectedMetrics: affected } : {});
    await screen.findByText(/Mario/);
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
  }

  it("dice qué métricas calculadas se recalculan", async () => {
    await openConfirm(["LTV/CAC", "Payback"]);
    expect(screen.getByText(/Se recalculan las métricas LTV\/CAC, Payback\./)).toBeInTheDocument();
  });

  it("con una sola, en singular", async () => {
    await openConfirm(["LTV/CAC"]);
    expect(screen.getByText(/Se recalculan la métrica LTV\/CAC\./)).toBeInTheDocument();
  });

  it("si no se sabe, no inventa nada", async () => {
    await openConfirm();
    expect(screen.queryByText(/Se recalculan/)).toBeNull();
  });

  it("el valor con decimales significativos se muestra completo", async () => {
    mockFetch(() => json(200, { history: [{ ...update, previous_value: 1.234, new_value: 1.5 }] }));
    setup({ currency: "ARS" });
    expect(await screen.findByText(/ARS 1,234/)).toBeInTheDocument();
  });
});
