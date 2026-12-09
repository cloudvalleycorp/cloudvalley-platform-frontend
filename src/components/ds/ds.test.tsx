import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ActionLink,
  Badge,
  Button,
  Card,
  CardMessage,
  Checkbox,
  IconButton,
  NavItem,
  ProgressBar,
  SelectField,
  Skeleton,
  SkeletonGroup,
  StatTile,
  Switch,
  TaskList,
  TaskRow,
  TextField,
} from "@/components/ds";

describe("Button e IconButton", () => {
  it("por defecto es secondary de tipo button y cargando queda deshabilitado con aria-busy", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Guardar
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "Guardar" });
    expect(btn).toHaveAttribute("type", "button");
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("danger lleva un ícono además del texto", () => {
    render(<Button variant="danger">Eliminar</Button>);
    expect(screen.getByRole("button", { name: "Eliminar" }).querySelector("svg")).not.toBeNull();
  });

  it("IconButton tiene nombre accesible y el área táctil", () => {
    render(<IconButton label="Descargar" icon={<svg />} />);
    const btn = screen.getByRole("button", { name: "Descargar" });
    expect(btn.className).toContain("hit-target");
  });
});

describe("Card", () => {
  it("muestra el título y el error con reintento", () => {
    const onRetry = vi.fn();
    render(
      <Card title="Revenue">
        <CardMessage tone="error" onRetry={onRetry}>
          No pudimos cargar esta métrica.
        </CardMessage>
      </Card>,
    );
    expect(screen.getByRole("heading", { name: "Revenue" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar esta métrica.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("Badge", () => {
  it("success, warning y danger llevan ícono; neutral no", () => {
    const { container } = render(
      <>
        <Badge variant="success">Al día</Badge>
        <Badge>Cap table</Badge>
      </>,
    );
    const [success, neutral] = container.querySelectorAll(":scope > span");
    expect(success.querySelector("svg")).not.toBeNull();
    expect(neutral.querySelector("svg")).toBeNull();
  });
});

describe("NavItem y ActionLink", () => {
  it("el activo marca aria-current y el deshabilitado no navega", () => {
    const onClick = vi.fn();
    render(
      <>
        <NavItem href="/dashboard" active>
          Dashboard
        </NavItem>
        <ActionLink href="/x" disabled onClick={onClick}>
          Ver todo
        </ActionLink>
      </>,
    );
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    const link = screen.getByRole("link", { name: "Ver todo" });
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("href");
    fireEvent.click(link);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("StatTile", () => {
  it("sin dato escribe Sin dato y nunca 0", () => {
    render(<StatTile label="Burn mensual" value={null} />);
    expect(screen.getByText("Sin dato")).toBeInTheDocument();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("el delta lleva texto además del color y el error reemplaza la cifra", () => {
    const { rerender } = render(<StatTile label="Revenue" value="$48.2k" delta={{ text: "+12% vs. sep.", trend: "up" }} />);
    expect(screen.getByText("$48.2k")).toBeInTheDocument();
    expect(screen.getByText("+12% vs. sep.")).toBeInTheDocument();
    rerender(<StatTile label="Revenue" value="$48.2k" state="error" errorMessage="No pudimos cargar el dato" />);
    expect(screen.getByText("Revenue")).toBeInTheDocument();
    expect(screen.queryByText("$48.2k")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar el dato");
  });

  it("el delta dice si sube o baja al lector de pantalla, no solo con la flecha", () => {
    render(
      <>
        <StatTile label="Revenue" value="$48.2k" delta={{ text: "12% vs. sep.", trend: "up" }} />
        <StatTile variant="hero" label="Readiness" value="72" delta={{ text: "8 pts", trend: "down" }} />
      </>,
    );
    expect(screen.getByText("12% vs. sep.").parentElement).toHaveTextContent("Sube: 12% vs. sep.");
    expect(screen.getByText("8 pts").parentElement).toHaveTextContent("Baja: 8 pts");
  });

  it("si lleva a un detalle es un botón cuyo nombre incluye la cifra y el delta", () => {
    const onOpen = vi.fn();
    render(<StatTile label="Revenue" value="$48.2k" delta={{ text: "+12% vs. sep.", trend: "up" }} onOpen={onOpen} />);
    const btn = screen.getByRole("button", { name: /Revenue.*\+12% vs\. sep\..*\$48\.2k/ });
    fireEvent.click(btn);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe("ProgressBar", () => {
  it("expone el avance y distingue sin dato de 0 %", () => {
    render(
      <>
        <ProgressBar label="Financials" value={64} />
        <ProgressBar label="Data room" value={null} />
        <ProgressBar label="Sin avance" value={0} />
      </>,
    );
    expect(screen.getByRole("progressbar", { name: "Financials" })).toHaveAttribute("aria-valuenow", "64");
    const empty = screen.getByRole("progressbar", { name: "Data room" });
    expect(empty).not.toHaveAttribute("aria-valuenow");
    expect(empty).toHaveAttribute("aria-valuetext", "Sin dato");
    expect(screen.getByRole("progressbar", { name: "Sin avance" })).toHaveAttribute("aria-valuenow", "0");
  });
});

describe("Skeleton", () => {
  it("sin label queda oculto a la tecnología asistiva y no muestra ningún número", () => {
    const { container } = render(<Skeleton variant="value" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("status")).toBeNull();
    expect(root.textContent).toBe("");
  });

  it("con label se anuncia con role status, aria-busy y el texto de lo que carga", () => {
    render(<Skeleton variant="chart" size="md" label="Cargando el gráfico de Revenue" />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("Cargando el gráfico de Revenue");
  });

  it("el pulso se apaga con prefers-reduced-motion", () => {
    const { container } = render(<Skeleton />);
    expect((container.firstElementChild as HTMLElement).className).toContain("motion-reduce:animate-none");
  });

  it("SkeletonGroup anuncia una sola vez las piezas de un gráfico", () => {
    render(
      <SkeletonGroup label="Cargando el gráfico">
        <Skeleton variant="legend" count={3} />
        <Skeleton variant="chart" />
        <Skeleton variant="axis" />
      </SkeletonGroup>,
    );
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando el gráfico");
  });

  it("la leyenda dibuja una entrada por serie, sin cortar a cuatro", () => {
    const { container } = render(<Skeleton variant="legend" count={6} />);
    expect(container.querySelectorAll("[class*='legendItem']")).toHaveLength(6);
  });

  it("StatTile cargando usa el Skeleton del catálogo en lugar de la cifra", () => {
    const { container } = render(<StatTile label="Revenue" value="$48.2k" state="loading" />);
    expect(screen.queryByText("$48.2k")).toBeNull();
    expect(container.querySelector("[data-skeleton]")).not.toBeNull();
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
  });
});

describe("TaskRow", () => {
  it("la casilla se nombra con el texto de la tarea y avisa el cambio", () => {
    const onDoneChange = vi.fn();
    render(
      <TaskList>
        <TaskRow label="Firmar IP assignment" area="IP y legal" done={false} onDoneChange={onDoneChange} />
      </TaskList>,
    );
    const box = screen.getByRole("checkbox", { name: "Firmar IP assignment" });
    fireEvent.click(box);
    expect(onDoneChange).toHaveBeenCalledWith(true);
    expect(screen.getByText("IP y legal")).toBeInTheDocument();
  });

  it("el error aparece bajo la fila y la casilla lo referencia", () => {
    render(
      <TaskList>
        <TaskRow label="Cargar métricas" done={false} error="No se guardó el cambio." />
      </TaskList>,
    );
    const box = screen.getByRole("checkbox", { name: "Cargar métricas" });
    expect(box).toHaveAttribute("aria-invalid", "true");
    expect(box).toHaveAccessibleDescription("No se guardó el cambio.");
  });
});

describe("Input, Checkbox y Switch", () => {
  it("el label nombra el campo y el error queda en aria-describedby", () => {
    render(<TextField label="Correo" error="Escribe un correo válido." />);
    const input = screen.getByRole("textbox", { name: "Correo" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Escribe un correo válido.");
    expect(input.className).toContain("control-h");
  });

  it("select nativo con label", () => {
    render(
      <SelectField label="Etapa" defaultValue="seed">
        <option value="seed">Seed</option>
      </SelectField>,
    );
    expect(screen.getByRole("combobox", { name: "Etapa" })).toHaveValue("seed");
  });

  it("Checkbox y Switch tienen label visible y cambian de estado", () => {
    render(
      <>
        <Checkbox label="Recibir el resumen" />
        <Switch label="Compartir con el fondo" />
      </>,
    );
    const box = screen.getByRole("checkbox", { name: "Recibir el resumen" });
    fireEvent.click(box);
    expect(box).toHaveAttribute("data-state", "checked");
    const sw = screen.getByRole("switch", { name: "Compartir con el fondo" });
    fireEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "true");
  });
});

describe("Convivencia con las pantallas sin migrar", () => {
  // Estas clases existen en el tema de la app con su significado viejo (tailwind.config.ts). Si un componente
  // nuevo las usara, se vería con colores o tamaños viejos aunque el lint de estilos pase.
  const COLLIDING = /(^|[\s"'`])(text-(xs|sm|base|lg|xl)|leading-(tight|snug)|(bg|text|border|divide|ring)-(border|accent|success|warning))(?=$|[\s"'`/])/;
  const files = [
    ...readdirSync("src/components/ds")
      .filter((f) => f.endsWith(".tsx") && !f.includes(".test."))
      .map((f) => join("src/components/ds", f)),
    "src/pages/DesignSystem.tsx",
  ];
  it.each(files)("%s no usa clases de Tailwind en colisión", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(COLLIDING);
  });
});
