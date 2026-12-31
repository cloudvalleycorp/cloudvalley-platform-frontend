import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MetricPropertyPanel } from "@/components/metrics/MetricPropertyPanel";
import type { MetricDef } from "@/lib/metrics";

const assistant = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@/contexts/AssistantContext", () => ({ useOpenAssistant: () => assistant.open }));

const metric = {
  id: "m1",
  name: "Revenue",
  category: "Finanzas",
  metric_type: "calculated",
  input_key: null,
  value_type: "money",
  unit: "USD",
  source: null,
  source_connection_id: null,
  formula_expression: null,
  query: null,
  description: "Ingresos",
} as unknown as MetricDef;

const renderPanel = (isOwner = true) =>
  render(
    <MemoryRouter>
    <MetricPropertyPanel
      metric={metric}
      creating={false}
      open
      isOwner={isOwner}
      companyId="c1"
      allMetrics={[metric]}
      categories={[{ id: "Finanzas", label: "Finanzas" }]}
      inputKeySuggestions={[]}
      defaultCategory="Finanzas"
      privacy={{}}
      onTogglePrivacy={vi.fn()}
      onClose={vi.fn()}
      onSaved={vi.fn()}
      onDeleted={vi.fn()}
    />
    </MemoryRouter>
  );

describe("MetricPropertyPanel: opciones avanzadas", () => {
  it("Tipo, Consulta y Configuración van plegados; lo importante queda a la vista", () => {
    renderPanel();
    expect(screen.getByText("General")).toBeInTheDocument();
    expect(screen.getByText("Opciones avanzadas")).toBeInTheDocument();
    expect(screen.queryByText("Tipo")).not.toBeInTheDocument();
    expect(screen.queryByText("Consulta")).not.toBeInTheDocument();
    expect(screen.queryByText("Configuración")).not.toBeInTheDocument();
  });

  it("al abrir Opciones avanzadas aparecen Tipo, Consulta y Configuración", () => {
    renderPanel();
    fireEvent.click(screen.getByText("Opciones avanzadas"));
    for (const name of ["Tipo", "Consulta", "Configuración"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("Eliminar no está en la fila de Guardar, va aparte y pide confirmación", () => {
    renderPanel();
    const eliminar = screen.getByRole("button", { name: /Eliminar métrica/ });
    const guardar = screen.getByRole("button", { name: "Guardar" });
    expect(guardar.parentElement?.contains(eliminar)).toBe(false);
    fireEvent.click(eliminar);
    expect(screen.getByText("Eliminar Revenue")).toBeInTheDocument();
  });
});

describe("MetricPropertyPanel: textos y visibilidad (AUD-360, AUD-551)", () => {
  it("avisa que la visibilidad se aplica al instante", () => {
    renderPanel();
    fireEvent.click(screen.getByText("Opciones avanzadas"));
    fireEvent.click(screen.getByRole("button", { name: "Configuración" }));
    expect(screen.getByText(/se aplica al instante/)).toBeInTheDocument();
  });

  it("el miembro lee 'dueño', no 'owner', y la nota de quién cambia la métrica sale una sola vez", () => {
    renderPanel(false);
    expect(screen.getAllByText(/Solo el dueño de la startup puede cambiar/)).toHaveLength(1);
    expect(screen.queryByText(/owner/)).not.toBeInTheDocument();
  });
});

describe("MetricPropertyPanel: miembro (no dueño) en solo lectura", () => {
  it("el miembro ve texto simple, la nota con qué hacer y solo Cerrar: sin Guardar, Eliminar ni acordeones", () => {
    renderPanel(false);
    expect(screen.getByText("Solo el dueño de la startup puede cambiar esta métrica. Si algo no está bien, pídeselo.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar métrica" })).not.toBeInTheDocument();
    expect(screen.queryByText("Opciones avanzadas")).not.toBeInTheDocument();
    expect(screen.queryByText("General")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Cerrar" }).length).toBeGreaterThan(0);
    // Texto, no campos de formulario.
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("Descripción")).toBeInTheDocument();
    expect(screen.getByText("Ingresos")).toBeInTheDocument();
    expect(screen.getByText("USD")).toBeInTheDocument();
    expect(screen.getByText("Calculada")).toBeInTheDocument();
    expect(screen.getByText("Los fondos pueden verla si se incluye en un reporte compartido o se vincula a un pedido.")).toBeInTheDocument();
  });

  it("sin descripción ni 'por qué importa' no hay filas vacías ni 'Sin dato'", () => {
    renderPanel(false);
    expect(screen.queryByText("Por qué importa")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin dato")).not.toBeInTheDocument();
  });

  it("un dato que se carga a mano dice que el miembro puede cargarlo y su tipo en una línea", () => {
    const input = { ...metric, metric_type: "input", input_key: "revenue", description: null } as unknown as MetricDef;
    render(
      <MemoryRouter>
        <MetricPropertyPanel
          metric={input}
          creating={false}
          open
          isOwner={false}
          companyId="c1"
          allMetrics={[input]}
          categories={[{ id: "Finanzas", label: "Finanzas" }]}
          inputKeySuggestions={[]}
          defaultCategory="Finanzas"
          privacy={{ m1: false }}
          onTogglePrivacy={vi.fn()}
          onClose={vi.fn()}
          onSaved={vi.fn()}
          onDeleted={vi.fn()}
        />
      </MemoryRouter>,
    );
    // El destino es un enlace real y se llama igual que la pantalla a la que lleva.
    const link = screen.getByRole("link", { name: "Valores" });
    // Lleva directo a la fila de esa métrica (mismo salto que "Cargar" en Resumen).
    expect(link).toHaveAttribute("href", "/metrics?tab=explorer&load=m1");
    expect(screen.queryByText(/Cargar mis números/)).not.toBeInTheDocument();
    expect(screen.getByText("Dato que cargas cada mes")).toBeInTheDocument();
    expect(screen.queryByText("Descripción")).not.toBeInTheDocument();
    expect(screen.getByText("Esta métrica está oculta para los fondos.")).toBeInTheDocument();
  });

  it("una calculada no ofrece 'cargar sus valores'", () => {
    renderPanel(false);
    expect(screen.queryByText(/Tú puedes cargar sus valores/)).not.toBeInTheDocument();
  });

  it("el dueño sigue editando: campos libres, Guardar y Eliminar métrica", () => {
    renderPanel(true);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar métrica" })).toBeInTheDocument();
    expect(screen.queryByText("Solo el dueño de la startup puede cambiar esta métrica.")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Revenue")).not.toHaveAttribute("readonly");
  });
});

describe("MetricPropertyPanel: encabezado en pantalla angosta", () => {
  it("reserva el lugar de la X de cierre y deja partir el título largo", () => {
    renderPanel(true);
    const title = screen.getByText("Revenue", { selector: "h2" });
    expect(title).toHaveClass("break-words", "min-w-0");
    const header = title.closest("div")?.parentElement as HTMLElement;
    expect(header).toHaveClass("pr-12");
    // Título y acciones en columna en móvil: las acciones pasan a una segunda fila.
    expect(title.parentElement).toHaveClass("flex-col", "sm:flex-row");
  });

  it("Opciones avanzadas tiene área táctil", () => {
    renderPanel(true);
    expect(screen.getByText("Opciones avanzadas").closest("button")).toHaveClass("hit-target");
  });
});

describe("MetricPropertyPanel: al preguntar al Asistente el panel modal se cierra", () => {
  it("abre el Asistente con el borrador y cierra el panel para que el Asistente sea usable", () => {
    const onClose = vi.fn();
    assistant.open.mockClear();
    render(
      <MemoryRouter>
        <MetricPropertyPanel
          metric={metric}
          creating={false}
          open
          isOwner
          companyId="c1"
          allMetrics={[metric]}
          categories={[{ id: "Finanzas", label: "Finanzas" }]}
          inputKeySuggestions={[]}
          defaultCategory="Finanzas"
          privacy={{}}
          onTogglePrivacy={vi.fn()}
          onClose={onClose}
          onSaved={vi.fn()}
          onDeleted={vi.fn()}
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Asistente/ }));
    expect(assistant.open).toHaveBeenCalledTimes(1);
    expect(assistant.open.mock.calls[0][0].metricFields.metric_id).toBe("m1");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("MetricPropertyPanel: preguntar al Asistente con cambios sin guardar", () => {
  const mount = (onClose = vi.fn()) => {
    assistant.open.mockClear();
    render(
      <MemoryRouter>
        <MetricPropertyPanel
          metric={metric}
          creating={false}
          open
          isOwner
          companyId="c1"
          allMetrics={[metric]}
          categories={[{ id: "Finanzas", label: "Finanzas" }]}
          inputKeySuggestions={[]}
          defaultCategory="Finanzas"
          privacy={{}}
          onTogglePrivacy={vi.fn()}
          onClose={onClose}
          onSaved={vi.fn()}
          onDeleted={vi.fn()}
        />
      </MemoryRouter>,
    );
    return onClose;
  };
  const dirty = () => fireEvent.change(screen.getByDisplayValue("Revenue"), { target: { value: "Revenue neto" } });

  it("sin cambios pregunta directo, sin diálogo", () => {
    const onClose = mount();
    fireEvent.click(screen.getByRole("button", { name: /Asistente/ }));
    expect(screen.queryByText("Tienes cambios sin guardar")).not.toBeInTheDocument();
    expect(assistant.open).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("con cambios avisa que se pierden y no cierra ni pregunta todavía", () => {
    const onClose = mount();
    dirty();
    fireEvent.click(screen.getByRole("button", { name: /Asistente/ }));
    expect(screen.getByText("Tienes cambios sin guardar")).toBeInTheDocument();
    expect(screen.getByText("Para preguntar al Asistente se cierra esta métrica y se pierden los cambios.")).toBeInTheDocument();
    expect(assistant.open).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Seguir editando conserva el borrador", () => {
    const onClose = mount();
    dirty();
    fireEvent.click(screen.getByRole("button", { name: /Asistente/ }));
    fireEvent.click(screen.getByRole("button", { name: "Seguir editando" }));
    expect(assistant.open).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Revenue neto")).toBeInTheDocument();
  });

  it("Descartar y preguntar abre el Asistente y cierra la métrica", () => {
    const onClose = mount();
    dirty();
    fireEvent.click(screen.getByRole("button", { name: /Asistente/ }));
    fireEvent.click(screen.getByRole("button", { name: "Descartar y preguntar" }));
    expect(assistant.open).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("MetricPropertyPanel: el foco termina en el Asistente tras Descartar y preguntar", () => {
  it("al terminar de cerrarse el diálogo y la hoja, el foco queda dentro del panel del Asistente y no en body", async () => {
    // Simula el panel del Asistente: open() le da el foco, como hace el Asistente real al abrirse.
    assistant.open.mockReset();
    assistant.open.mockImplementation(() => {
      setTimeout(() => document.getElementById("fake-assistant-input")?.focus(), 0);
    });
    // jsdom no anima: se simula la salida animada (Radix espera animationend antes de desmontar), como en el navegador.
    const realGetComputedStyle = window.getComputedStyle.bind(window);
    const styleSpy = vi.spyOn(window, "getComputedStyle").mockImplementation((el: Element, pseudo?: string | null) => {
      const style = realGetComputedStyle(el, pseudo);
      if (el.getAttribute?.("data-state") !== "closed") return style;
      return new Proxy(style, {
        get: (t, k) => {
          if (k === "animationName") return "exit";
          const v = Reflect.get(t, k, t);
          return typeof v === "function" ? v.bind(t) : v;
        },
      });
    });
    // El diálogo (200 ms) termina antes que la hoja (500 ms): cuando devuelve el foco, el botón del editor sigue en el DOM.
    const startedAt = Date.now();
    const endAnimations = setInterval(() => {
      const sheetMayEnd = Date.now() - startedAt > 1000;
      document.querySelectorAll('[data-state="closed"]').forEach((el) => {
        if (el.getAttribute("role") !== "alertdialog" && !sheetMayEnd) return;
        el.dispatchEvent(Object.assign(new Event("animationend", { bubbles: true }), { animationName: "exit" }));
      });
    }, 100);
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <MemoryRouter>
          <div role="complementary" aria-label="Asistente" id="fake-assistant">
            <input id="fake-assistant-input" aria-label="Pregunta" />
          </div>
          <MetricPropertyPanel
            metric={metric}
            creating={false}
            open={open}
            isOwner
            companyId="c1"
            allMetrics={[metric]}
            categories={[{ id: "Finanzas", label: "Finanzas" }]}
            inputKeySuggestions={[]}
            defaultCategory="Finanzas"
            privacy={{}}
            onTogglePrivacy={vi.fn()}
            onClose={() => setOpen(false)}
            onSaved={vi.fn()}
            onDeleted={vi.fn()}
          />
        </MemoryRouter>
      );
    }
    render(<Host />);
    fireEvent.change(screen.getByDisplayValue("Revenue"), { target: { value: "Revenue neto" } });
    fireEvent.click(screen.getByRole("button", { name: /Asistente/ }));
    fireEvent.click(screen.getByRole("button", { name: "Descartar y preguntar" }));
    await waitFor(
      () => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      },
      { timeout: 3000 },
    );
    await waitFor(() => expect(document.getElementById("fake-assistant")!.contains(document.activeElement)).toBe(true));
    clearInterval(endAnimations);
    styleSpy.mockRestore();
    assistant.open.mockReset();
  });
});

describe("MetricPropertyPanel: textos de las acciones del encabezado", () => {
  it("el botón dice 'Preguntar al Asistente' y el ícono usa el token de tamaño", () => {
    renderPanel();
    const button = screen.getByRole("button", { name: "Preguntar al Asistente" });
    expect(button.querySelector("svg")?.getAttribute("class")).toMatch(/icon/);
    expect(button.querySelector("svg")?.getAttribute("width")).not.toBe("13");
  });
});
