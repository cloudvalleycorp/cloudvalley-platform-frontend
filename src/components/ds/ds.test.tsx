import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import type React from "react";
import { Flag } from "lucide-react";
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

  // Clases de la pill dentro de la fila: en estrecho puede partir línea (nunca puntos suspensivos); desde sm, como siempre.
  const PILL_CLASS = "self-start max-sm:!whitespace-normal sm:self-auto";

  // HTML de la fila sin área, tomado antes del arreglo de 390 px (2026-12-18): sin área nada cambia.
  const noIds = (html: string) => html.replace(/«[^»]*»|:[^:"\s]+:/g, "ID");
  const rowHtml = (ui: React.ReactElement) => {
    const { container, unmount } = render(<TaskList>{ui}</TaskList>);
    const html = noIds(container.querySelector("li")!.outerHTML);
    unmount();
    return html;
  };

  it("sin área el HTML de la fila es exactamente el de antes", () => {
    expect(rowHtml(<TaskRow label="Cargar métricas" done={false} />)).toBe(
      '<li class="_item_6946ed"><div class="_row_6946ed"><button type="button" role="checkbox" aria-checked="false" data-state="unchecked" value="on" class="_box_be6520 hit-target" aria-labelledby="ID-texto"></button><span id="ID-texto" class="_text_6946ed">Cargar métricas</span></div></li>',
    );
    expect(rowHtml(<TaskRow label="Abrir" done onOpen={() => undefined} />)).toBe(
      '<li class="_item_6946ed"><div class="_row_6946ed _done_6946ed _clickable_6946ed"><button type="button" role="checkbox" aria-checked="true" data-state="checked" value="on" class="_box_be6520 hit-target" aria-labelledby="ID-texto"><span data-state="checked" style="pointer-events: none;"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg></span></button><button type="button" id="ID-texto" class="_text_6946ed _open_6946ed hit-target">Abrir</button></div></li>',
    );
    expect(rowHtml(<TaskRow label="Solo lectura" done={false} disabled error="No se guardó el cambio." />)).toBe(
      '<li class="_item_6946ed"><div class="_row_6946ed _disabled_6946ed"><button type="button" role="checkbox" aria-checked="false" data-state="unchecked" data-disabled="" disabled="" value="on" class="_box_be6520 hit-target" aria-labelledby="ID-texto" aria-invalid="true" aria-describedby="ID-error"></button><span id="ID-texto" class="_text_6946ed">Solo lectura</span></div><p id="ID-error" class="_error_6946ed" role="alert"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-alert" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" x2="12" y1="8" y2="12"></line><line x1="12" x2="12.01" y1="16" y2="16"></line></svg>No se guardó el cambio.</p></li>',
    );
  });

  it("con área, texto y pill comparten un contenedor en columna en estrecho y en fila desde sm", () => {
    render(
      <TaskList>
        <TaskRow label="Enviar el Update" area="Crítica · Vence en 3 días" done={false} onOpen={() => undefined} />
      </TaskList>,
    );
    const text = screen.getByRole("button", { name: "Enviar el Update" });
    const pill = screen.getByText("Crítica · Vence en 3 días").parentElement!;
    const stack = text.parentElement!;
    expect(pill.parentElement).toBe(stack);
    expect(stack.className.split(" ")).toEqual(expect.arrayContaining(["flex", "min-w-0", "flex-1", "flex-col", "sm:flex-row", "sm:items-center", "sm:gap-3"]));
    // En estrecho la pill queda alineada con el texto y puede partir línea en lugar de recortarse.
    expect(pill.className.split(" ")).toEqual(expect.arrayContaining(["self-start", "max-sm:!whitespace-normal", "sm:self-auto"]));
    expect(text).toHaveClass("hit-target");
  });

  it("con área, en estrecho la fila se alinea arriba y la casilla va con la primera línea; desde sm no cambia", () => {
    render(
      <TaskList>
        <TaskRow label="Preparar el data room para la ronda semilla con un título largo" area="Crítica · Vence en 3 días" done={false} onOpen={() => undefined} />
      </TaskList>,
    );
    const box = screen.getByRole("checkbox", { name: "Preparar el data room para la ronda semilla con un título largo" });
    const row = box.parentElement!;
    const rowClasses = row.className.split(" ");
    expect(rowClasses).toContain("max-sm:!items-start");
    // Solo en estrecho: ninguna clase de alineación sin prefijo ni con sm: que cambie la fila desde sm.
    expect(rowClasses.filter((c) => /items-|self-/.test(c))).toEqual(["max-sm:!items-start"]);
    // La casilla lleva la clase del módulo cuyo margen solo existe debajo de sm (@media not all and (min-width: 640px)).
    expect(box.className.split(" ")).toEqual(expect.arrayContaining([expect.stringMatching(/^_firstLine_/), "hit-target"]));
    expect(box.className.split(" ").filter((c) => c.startsWith("sm:") || c.startsWith("max-sm:"))).toEqual([]);
  });

  it("sin área ni la fila ni la casilla llevan las clases de alineación arriba", () => {
    render(
      <TaskList>
        <TaskRow label="Cargar métricas" done={false} />
      </TaskList>,
    );
    const box = screen.getByRole("checkbox", { name: "Cargar métricas" });
    expect(box.parentElement!.className).not.toContain("items-start");
    expect(box.className).not.toMatch(/_firstLine_/);
  });

  it("con área y tono warning en el contenedor nuevo conserva ícono y texto completo", () => {
    render(
      <TaskList>
        <TaskRow label="Enviar el Update" area="Crítica · Vencida hace 2 días" areaTone="warning" done={false} />
      </TaskList>,
    );
    const pill = screen.getByText("Crítica · Vencida hace 2 días").parentElement!;
    expect(pill.querySelector("svg")).not.toBeNull();
    expect(pill.parentElement!.className).toContain("flex-col");
    expect(pill.textContent).toBe("Crítica · Vencida hace 2 días");
  });

  const pillOf = (ui: React.ReactElement) => {
    const { container, unmount } = render(<TaskList>{ui}</TaskList>);
    const html = container.querySelector("li > div > div > span:last-child")?.outerHTML;
    unmount();
    return html;
  };
  const badgeOf = (ui: React.ReactElement) => {
    const { container, unmount } = render(ui);
    const html = container.firstElementChild?.outerHTML;
    unmount();
    return html;
  };

  it("sin areaTone la pill es exactamente la Badge neutral de antes, sin ícono", () => {
    const pill = pillOf(<TaskRow label="Firmar IP assignment" area="IP y legal" done={false} />);
    expect(pill).toBe(badgeOf(<Badge variant="neutral" className={PILL_CLASS}>IP y legal</Badge>));
    expect(pill).not.toContain("<svg");
  });

  it("areaTone warning muestra la Badge warning con ícono y conserva el texto", () => {
    const pill = pillOf(<TaskRow label="Enviar el Update" area="Crítica · Vencida hace 2 días" areaTone="warning" done={false} />);
    expect(pill).toBe(badgeOf(<Badge variant="warning" className={PILL_CLASS}>Crítica · Vencida hace 2 días</Badge>));
    expect(pill).not.toBe(badgeOf(<Badge variant="neutral" className={PILL_CLASS}>Crítica · Vencida hace 2 días</Badge>));
    expect(pill).toContain("<svg");
    expect(screen.queryByText("Crítica · Vencida hace 2 días")).toBeNull();
  });
});

describe("Badge de prioridad", () => {
  it("Crítica usa Badge neutral con ícono propio: mismo color que Recomendada y Opcional, distinta por ícono y texto", () => {
    const { container } = render(
      <>
        <Badge variant="neutral" icon={<Flag aria-hidden="true" data-testid="flag" />}>Crítica</Badge>
        <Badge variant="neutral">Recomendada</Badge>
      </>,
    );
    const [critical, recommended] = Array.from(container.children);
    expect(critical.className).toBe(recommended.className);
    expect(critical.querySelector("svg")).not.toBeNull();
    expect(recommended.querySelector("svg")).toBeNull();
    expect(screen.getByText("Crítica")).toBeInTheDocument();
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

describe("Peso de fuente: solo con tokens", () => {
  // `font-weight` con número suelto saltea --font-weight-regular, -medium y -semibold (tokens.css).
  // Se exceptúa tokens.css (los define) y los descriptores de @font-face (no aceptan var()).
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".css") ? [join(dir, e.name)] : []));
  const cssFiles = walk("src").filter((f) => !f.replace(/\\/g, "/").endsWith("styles/tokens.css"));
  it.each(cssFiles)("%s no escribe font-weight con un número", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(/font-weight:\s*\d/);
  });
  it("tokens.css define los tres pesos", () => {
    const css = readFileSync("src/styles/tokens.css", "utf8");
    for (const w of ["regular", "medium", "semibold"]) expect(css).toContain(`--font-weight-${w}:`);
  });

  it("<strong> y <b> usan el peso medio (Inter 700 no se carga)", () => {
    expect(readFileSync("src/index.css", "utf8")).toMatch(/b,\s*strong\s*\{[^}]*font-weight:\s*var\(--font-weight-medium\)/);
  });

  // El 600 es solo para títulos de sección (SKILL.md, Tipografía). Estos primitivos no son títulos.
  it.each([
    "src/components/ui/badge.tsx",
    "src/components/ui/dropdown-menu.tsx",
    "src/components/ui/context-menu.tsx",
    "src/components/ui/menubar.tsx",
    "src/components/ui/select.tsx",
    "src/components/AppSidebar.tsx",
    "src/components/AppLayout.tsx",
  ])("%s no usa font-semibold", (file) => {
    expect(readFileSync(file, "utf8")).not.toContain("font-semibold");
  });
});
