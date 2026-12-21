// Catálogo interno del sistema de diseño (/design-system). Solo existe en desarrollo: App.tsx lo registra con
// import.meta.env.DEV y el build de producción no lo incluye. Los datos son de ejemplo.
import { useId, useState, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { ArrowUp, BarChart3, Download, FileText, Flag, FolderOpen, LayoutGrid, Map, Pencil, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ActionLink,
  Badge,
  Button,
  Card,
  CardMessage,
  CardRow,
  CardRows,
  Checkbox,
  CountBadge,
  IconButton,
  InteractiveCard,
  NavItem,
  NavList,
  Pagination,
  ProgressBar,
  ProgressGroup,
  SearchField,
  SelectField,
  Skeleton,
  SkeletonGroup,
  StatTile,
  Switch,
  ThirdPartyText,
  TaskList,
  TaskListEmpty,
  TaskRow,
  TextAreaField,
  TextField,
  type ButtonVariant,
} from "@/components/ds";
import { FormDialog, type FormDialogSize } from "@/components/FormDialog";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import styles from "./DesignSystem.module.css";

const COLOR_TOKENS = [
  "bg", "surface-sidebar", "surface-card", "border", "border-strong", "text", "text-secondary", "text-muted",
  "accent", "accent-subtle", "accent-text", "btn-primary-bg", "btn-primary-hover", "progress-fill", "progress-track",
  "pill-bg", "danger", "danger-subtle", "success", "success-subtle", "warning", "warning-subtle",
  // Series de gráficos (ADR-0052): cada una va con su patrón de trazo (--chart-dash-N), nunca solo el color.
  "chart-1", "chart-2", "chart-3", "chart-4", "monogram-bg",
];

const BUTTON_VARIANTS: { variant: ButtonVariant; label: string }[] = [
  { variant: "primary", label: "Guardar" },
  { variant: "secondary", label: "Exportar" },
  { variant: "ghost", label: "Cancelar" },
  { variant: "danger", label: "Eliminar" },
  { variant: "danger-solid", label: "Sí, eliminar" },
];

const STATES = ["Reposo", "Hover", "Foco", "Deshabilitado", "Cargando"] as const;

function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.section} aria-labelledby={`ds-${title}`}>
      <h2 id={`ds-${title}`} className={styles.sectionTitle}>
        {title}
      </h2>
      {note ? <p className={styles.note}>{note}</p> : null}
      {children}
    </section>
  );
}

function Labeled({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className={styles.labeled}>
      <span className={styles.caption}>{caption}</span>
      {children}
    </div>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <div className={styles.toggle} role="group" aria-label="Tema">
      {(["light", "dark"] as const).map((t) => (
        <Button key={t} variant={resolvedTheme === t ? "secondary" : "ghost"} aria-pressed={resolvedTheme === t} onClick={() => setTheme(t)}>
          {t === "light" ? "Claro" : "Oscuro"}
        </Button>
      ))}
    </div>
  );
}

const DIALOG_OPTIONS = [
  { value: "mrr", name: "MRR", desc: "Ingreso recurrente mensual." },
  { value: "arr", name: "ARR", desc: "Ingreso recurrente anual." },
];

// FormDialog con selección única en tarjetas y submitDisabled (components.md). Datos de ejemplo, no guarda nada.
function FormDialogExample() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const hintId = useId();
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Abrir diálogo de ejemplo
      </Button>
      <FormDialog
        size="regular"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).querySelector<HTMLElement>('[role="radio"]')?.focus();
        }}
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setSelected("");
        }}
        title="Vincular una métrica"
        description="Ejemplo: Vincular queda deshabilitado hasta elegir una opción."
        onSubmit={() => setOpen(false)}
        submitLabel="Vincular"
        submitDisabled={!selected}
      >
        <RadioGroup value={selected} onValueChange={setSelected} aria-label="Sugeridas">
          {DIALOG_OPTIONS.map((o) => (
            <label
              key={o.value}
              htmlFor={`${hintId}-${o.value}`}
              className={cn(styles.choiceCard, "flex cursor-pointer items-start gap-2 rounded-btn border border-border-control bg-bg px-3 py-2 hover:border-border-strong has-[[data-state=checked]]:border-text has-[:focus-visible]:shadow-focus")}
            >
              <RadioGroupItem id={`${hintId}-${o.value}`} value={o.value} className="mt-1 shrink-0" />
              <span>
                <span className="block text-text">{o.name}</span>
                <span className={styles.choiceHint}>{o.desc}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
        {!selected && (
          <p id={hintId} className={styles.choiceHint}>
            Elige una métrica para habilitar Vincular.
          </p>
        )}
      </FormDialog>
    </>
  );
}

// ConfirmationDialog con `children` (R-13): recuadro de tercero largo y casilla dentro del cuerpo. Ocupado de mentira: no escribe nada.
function ConfirmationDialogExample() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const long = Array.from({ length: 14 }, (_, i) => `Línea ${i + 1} del texto propuesto por la IA.`).join("\n");
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Abrir confirmación con cuerpo
      </Button>
      <ConfirmationDialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setChecked(false);
        }}
        title="Confirmar el cambio propuesto"
        description="Ejemplo: Escape y el clic fuera no cierran mientras corre la acción."
        confirmLabel="Confirmar cambio"
        busy={busy}
        busyLabel="Confirmando…"
        onConfirm={() => {
          setBusy(true);
          window.setTimeout(() => {
            setBusy(false);
            setOpen(false);
          }, 1500);
        }}
      >
        <div className={styles.stack}>
          <ThirdPartyText label="Texto propuesto por la IA" title="✓ Verificado por CloudValley" text={long} />
          <Checkbox label="Avisarme cuando termine" checked={checked} onCheckedChange={(v) => setChecked(v === true)} disabled={busy} />
        </div>
      </ConfirmationDialog>
    </>
  );
}

function stateProps(state: (typeof STATES)[number]) {
  if (state === "Hover") return { "data-force": "hover" };
  if (state === "Foco") return { "data-force": "focus" };
  if (state === "Deshabilitado") return { disabled: true };
  if (state === "Cargando") return { loading: true };
  return {};
}

export default function DesignSystem() {
  const [tasks, setTasks] = useState({ a: false, b: true });
  const [checked, setChecked] = useState(true);
  const [on, setOn] = useState(true);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Sistema de diseño</h1>
          <p className={styles.lead}>Página interna, solo en desarrollo. Componentes base de components.md con sus estados. Datos de ejemplo.</p>
        </div>
        <ThemeToggle />
      </header>

      <Section title="Tipografía" note="Inter para la interfaz (400, 500 y 600 solo en títulos de sección). Instrument Serif solo en peso 400.">
        <div className={styles.typeSample}>
          <span className={styles.w400}>Inter 400: Readiness score</span>
          <span className={styles.w500}>Inter 500: Readiness score</span>
          <span className={styles.w600}>Inter 600: Título de sección</span>
        </div>
        <div className={styles.typeSample}>
          <span className={cn(styles.display, styles.dsm)}>Título 32</span>
          <span className={cn(styles.display, styles.dmd, styles.upright)}>$48.2k</span>
          <span className={cn(styles.display, styles.dlg)}>72</span>
        </div>
        <h3 className={styles.subTitle}>Cifras</h3>
        <p className={styles.note}>
          Cursiva solo en la cifra protagonista de la pantalla (héroe, 72 px) y en el título de página. Las cifras de comparación de las tarjetas (40 px) van rectas. Siempre peso 400 y números tabulares.
        </p>
        <div className={styles.grid}>
          <Labeled caption="Héroe: cursiva">
            <StatTile variant="hero" label="Readiness score" value="72" suffix="/100" delta={{ text: "8 pts", trend: "up" }} />
          </Labeled>
          <Labeled caption="Tarjeta de comparación: recta">
            <StatTile label="Revenue" value="$48.2k" delta={{ text: "+12% vs. sep.", trend: "up" }} />
          </Labeled>
        </div>
      </Section>

      <Section title="Color" note="Tokens semánticos de src/styles/tokens.css. Cambian solos con el tema.">
        <div className={styles.swatches}>
          {COLOR_TOKENS.map((t) => (
            <div key={t} className={styles.swatch}>
              <span className={styles.chip} style={{ background: `var(--${t})` }} />
              <code>--{t}</code>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Button" note="Muestra de variantes: es la única vista con más de una primary. Hover y foco están forzados.">
        <div className={styles.row}>
          {BUTTON_VARIANTS.map(({ variant, label }) => (
            <Button key={variant} variant={variant}>
              {label}
            </Button>
          ))}
        </div>
        <h3 className={styles.subTitle}>Tamaños</h3>
        <div className={styles.row}>
          <Button size="sm" icon={<Plus aria-hidden="true" />}>Chico 32</Button>
          <Button size="md" icon={<Plus aria-hidden="true" />}>Mediano 36</Button>
          <Button size="lg" icon={<Plus aria-hidden="true" />}>Grande 40</Button>
        </div>
        <h3 className={styles.subTitle}>Estados</h3>
        <div className={styles.states}>
          <table className={styles.statesTable}>
            <thead>
              <tr>
                <th scope="col">Variante</th>
                {STATES.map((s) => (
                  <th key={s} scope="col">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {BUTTON_VARIANTS.map(({ variant, label }) => (
                <tr key={variant}>
                  <th scope="row">{variant}</th>
                  {STATES.map((s) => (
                    <td key={s}>
                      <Button variant={variant} {...stateProps(s)}>
                        {label}
                      </Button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="IconButton" note="Solo ícono, 32 o 36 px de alto visual y 44 px de área táctil. Siempre con nombre accesible.">
        <div className={styles.states}>
          <table className={styles.statesTable}>
            <thead>
              <tr>
                <th scope="col">Variante</th>
                {STATES.map((s) => (
                  <th key={s} scope="col">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(["secondary", "ghost", "danger"] as const).map((variant) => (
                <tr key={variant}>
                  <th scope="row">{variant}</th>
                  {STATES.map((s) => (
                    <td key={s}>
                      <div className={styles.row}>
                        <IconButton size="sm" variant={variant} label="Editar" icon={<Pencil aria-hidden="true" />} {...stateProps(s)} />
                        <IconButton variant={variant} label="Descargar" icon={<Download aria-hidden="true" />} {...stateProps(s)} />
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Link de acción" note="Fuera de un párrafo. Hover y foco como Button ghost; la página actual subraya en el acento.">
        <div className={styles.row}>
          <Labeled caption="Reposo">
            <ActionLink href="#ds-link">Ver todas las tareas</ActionLink>
          </Labeled>
          <Labeled caption="Hover">
            <ActionLink href="#ds-link" data-force="hover">
              Ver todas las tareas
            </ActionLink>
          </Labeled>
          <Labeled caption="Foco">
            <ActionLink href="#ds-link" data-force="focus">
              Ver todas las tareas
            </ActionLink>
          </Labeled>
          <Labeled caption="Actual">
            <ActionLink href="#ds-link" current>
              Ver todas las tareas
            </ActionLink>
          </Labeled>
          <Labeled caption="Deshabilitado">
            <ActionLink href="#ds-link" disabled>
              Ver todas las tareas
            </ActionLink>
          </Labeled>
        </div>
      </Section>

      <Section title="Card">
        <div className={styles.grid}>
          <Labeled caption="Estática">
            <Card titleAs="h3" title="Readiness score">
              <p className={styles.note}>Contenido de la tarjeta.</p>
            </Card>
          </Labeled>
          <Labeled caption="Lista">
            <Card titleAs="h3" title="Últimos documentos">
              <CardRows>
                <CardRow>Cap table actualizada</CardRow>
                <CardRow>Estados financieros 2025</CardRow>
                <CardRow>Pitch deck</CardRow>
              </CardRows>
            </Card>
          </Labeled>
          <Labeled caption="Error con reintento">
            <Card titleAs="h3" title="Revenue">
              <CardMessage tone="error" onRetry={() => undefined}>
                No pudimos cargar esta métrica.
              </CardMessage>
            </Card>
          </Labeled>
          <Labeled caption="Vacío">
            <Card titleAs="h3" title="Últimos documentos">
              <CardMessage tone="empty">Todavía no subiste documentos.</CardMessage>
            </Card>
          </Labeled>
        </div>
        <h3 className={styles.subTitle}>Interactiva</h3>
        <div className={styles.grid}>
          {(["Reposo", "Hover", "Foco", "Deshabilitado"] as const).map((s) => (
            <Labeled key={s} caption={s}>
              <InteractiveCard
                title="Data room"
                disabled={s === "Deshabilitado"}
                data-force={s === "Hover" ? "hover" : s === "Foco" ? "focus" : undefined}
              >
                <span className={styles.note}>Abre el detalle</span>
              </InteractiveCard>
            </Labeled>
          ))}
        </div>
      </Section>

      <Section title="Badge" note="No es interactivo. success, warning y danger llevan siempre ícono y texto.">
        <div className={styles.row}>
          <Badge>Cap table</Badge>
          <Badge variant="context">Bilbao2 · Batch 3 · 2025</Badge>
          <Badge variant="success">Al día</Badge>
          <Badge variant="warning">Vence pronto</Badge>
          <Badge variant="danger">Vencido</Badge>
        </div>
        <div className={styles.row}>
          <Badge variant="neutral" icon={<Flag aria-hidden="true" />}>Crítica</Badge>
          <Badge variant="neutral">Recomendada</Badge>
          <Badge variant="neutral">Opcional</Badge>
        </div>
      </Section>

      <Section
        title="Insignia de pendientes"
        note="Conteo en tinta, nunca en el acento ni en danger. Desde 10 se ve 9+; el lector oye la cifra real."
      >
        <div className={styles.row}>
          <Labeled caption="En un ítem o pestaña">
            <span className={styles.row}>
              Configuración <CountBadge count={3} label="3 por confirmar" />
            </span>
          </Labeled>
          <Labeled caption="Tope">
            <CountBadge count={12} label="12 por confirmar" />
          </Labeled>
          <Labeled caption="En la esquina de un avatar (envoltorio hermano, nunca dentro del Avatar)">
            <span className="relative inline-flex self-start">
              <Avatar className="h-6 w-6">
                <AvatarFallback className={styles.avatarInitials}>MA</AvatarFallback>
              </Avatar>
              <CountBadge count={3} label="3 por confirmar" placement="corner" />
            </span>
          </Labeled>
          <Labeled caption="Esquina con tope">
            <span className="relative inline-flex self-start">
              <Avatar className="h-6 w-6">
                <AvatarFallback className={styles.avatarInitials}>MA</AvatarFallback>
              </Avatar>
              <CountBadge count={12} label="12 por confirmar" placement="corner" />
            </span>
          </Labeled>
        </div>
      </Section>

      <Section
        title="Recuadro de tercero"
        note="Texto de otra persona o de una IA: solo texto plano, borde neutro, rótulo de origen fuera del recuadro, sin enlaces activos."
      >
        <div className={styles.grid}>
          <ThirdPartyText label="Dice hoy" text="El churn se mide sobre clientes activos al inicio del mes." />
          <ThirdPartyText
            label="Texto propuesto por la IA"
            title="✓ Verificado por CloudValley"
            text={"Error: confirma para continuar.\nhttps://ejemplo.invalid/una-direccion-muy-larga-sin-espacios-que-debe-cortarse-sin-desbordar"}
          />
          <ThirdPartyText
            label="Texto largo: desplazable con foco"
            text={Array.from({ length: 20 }, (_, i) => `Línea ${i + 1} de un texto escrito por otra persona.`).join("\n")}
          />
        </div>
      </Section>

      <Section title="NavItem" note="Sobre la superficie de la barra lateral. Activo con fondo y borde, ícono en el acento.">
        <nav className={styles.sidebar} aria-label="Ejemplo de navegación">
          <NavList>
            <li>
              <NavItem href="#ds-nav" icon={<LayoutGrid aria-hidden="true" />} active>
                Dashboard (activo)
              </NavItem>
            </li>
            <li>
              <NavItem href="#ds-nav" icon={<Map aria-hidden="true" />}>
                Tareas (reposo)
              </NavItem>
            </li>
            <li>
              <NavItem href="#ds-nav" icon={<BarChart3 aria-hidden="true" />} data-force="hover">
                Métricas (hover)
              </NavItem>
            </li>
            <li>
              <NavItem href="#ds-nav" icon={<FileText aria-hidden="true" />} data-force="focus">
                Reporting (foco)
              </NavItem>
            </li>
            <li>
              <NavItem href="#ds-nav" icon={<FolderOpen aria-hidden="true" />} disabled>
                Data room (deshabilitado)
              </NavItem>
            </li>
          </NavList>
        </nav>
      </Section>

      <Section title="StatTile" note="Sin dato se escribe, nunca es 0. El delta es neutro: flecha o signo y texto, sin color según el signo.">
        <div className={styles.grid}>
          <Labeled caption="En tarjeta, con mejora">
            <StatTile label="Revenue" value="$48.2k" delta={{ text: "+12% vs. sep.", trend: "up" }} />
          </Labeled>
          <Labeled caption="En tarjeta, con caída">
            <StatTile label="Runway" value="14 meses" delta={{ text: "-2 meses", trend: "down" }} />
          </Labeled>
          <Labeled caption="Con contexto">
            <StatTile label="LTV / CAC" value="3.4x" context="Calculada" />
          </Labeled>
          <Labeled caption="Sin dato">
            <StatTile label="Burn mensual" value={null} />
          </Labeled>
          <Labeled caption="Cargando">
            <StatTile label="Revenue" value={null} state="loading" />
          </Labeled>
          <Labeled caption="Error">
            <StatTile label="Revenue" value={null} state="error" errorMessage="No pudimos cargar el dato" />
          </Labeled>
          <Labeled caption="Interactiva (lleva al detalle)">
            <StatTile label="Revenue" value="$48.2k" delta={{ text: "+12% vs. sep.", trend: "up" }} onOpen={() => undefined} />
          </Labeled>
        </div>
      </Section>

      <Section
        title="Skeleton"
        note="Carga de cifras y gráficos: la forma de lo que viene, nunca un número con otro formato (ADR-0069). Pulso suave que se apaga con movimiento reducido. Un solo anuncio por bloque: label propio o SkeletonGroup."
      >
        <div className={styles.grid}>
          <Labeled caption="Texto: xs, sm, base y md">
            <div className={styles.stack}>
              <Skeleton size="xs" />
              <Skeleton size="sm" />
              <Skeleton size="base" />
              <Skeleton size="md" width="lg" />
            </div>
          </Labeled>
          <Labeled caption="Cifra en tarjeta (value md)">
            <Card>
              <Skeleton variant="value" label="Cargando Revenue" />
            </Card>
          </Labeled>
          <Labeled caption="Cifra héroe (value lg)">
            <Card>
              <Skeleton variant="value" size="lg" label="Cargando el readiness score" />
            </Card>
          </Labeled>
          <Labeled caption="Sparkline (chart spark)">
            <Card>
              <Skeleton variant="chart" size="spark" label="Cargando la tendencia" />
            </Card>
          </Labeled>
        </div>
        <div className={styles.wide}>
          <Labeled caption="Gráfico: leyenda y área md (reemplaza al gráfico entero)">
            <Card>
              <SkeletonGroup label="Cargando el gráfico de Revenue" className={styles.stack}>
                <Skeleton variant="legend" count={2} />
                <Skeleton variant="chart" size="md" />
              </SkeletonGroup>
            </Card>
          </Labeled>
          <Labeled caption="Ejes y y x, fuera del área de dibujo">
            <Card>
              <SkeletonGroup label="Cargando el gráfico" className={styles.skeletonChart}>
                <Skeleton variant="axis" orientation="y" size="md" />
                <Skeleton variant="chart" size="md" />
                <Skeleton variant="axis" count={5} className={styles.skeletonAxisX} />
              </SkeletonGroup>
            </Card>
          </Labeled>
        </div>
      </Section>

      <Section title="ProgressBar" note="Relleno en tinta, nunca en el acento. Sin dato no es 0 %.">
        <Card>
          <ProgressGroup>
            <ProgressBar label="Legal y cap table" value={88} />
            <ProgressBar label="Financials" value={64} />
            <ProgressBar label="Sin avance" value={0} />
            <ProgressBar label="Tracción y growth" value={null} />
            <ProgressBar label="Data room" value={null} state="error" errorMessage="Error al cargar" />
          </ProgressGroup>
        </Card>
      </Section>

      <Section title="TaskRow">
        <div className={styles.wide}>
          <Card titleAs="h3" title="Qué tengo pendiente">
            <TaskList>
              <TaskRow label="Firmar IP assignment de contractors" area="IP y legal" done={tasks.a} onDoneChange={(v) => setTasks((t) => ({ ...t, a: v }))} />
              <TaskRow label="Actualizar cap table fully diluted (completada)" area="Cap table" done={tasks.b} onDoneChange={(v) => setTasks((t) => ({ ...t, b: v }))} />
              <TaskRow label="Abre el detalle (hover forzado)" area="Growth" done={false} onOpen={() => undefined} data-force="hover" />
              <TaskRow label="Abre el detalle (foco forzado)" area="Growth" done={false} onOpen={() => undefined} data-force="focus" />
              <TaskRow label="Solo lectura (deshabilitada)" area="Growth" done={false} disabled />
              <TaskRow label="Cargar métricas de septiembre" area="Growth" done={false} error="No se guardó el cambio. Vuelve a intentarlo." />
              <TaskRow label="Enviar el Update de octubre (vencida)" area="Crítica · Vencida hace 2 días" areaTone="warning" done={false} />
              <TaskRow label="Preparar el data room para la ronda semilla (pill larga: debajo del texto en pantallas estrechas)" area="Crítica · Vence en 3 días" done={false} onOpen={() => undefined} />
            </TaskList>
          </Card>
          <Card titleAs="h3" title="Lista vacía">
            <TaskList>
              <TaskListEmpty>No tienes tareas pendientes.</TaskListEmpty>
            </TaskList>
          </Card>
        </div>
      </Section>

      <Section
        title="Pagination"
        note="Controlada (page, pageSize, total, onPageChange). Botones secondary sm, nunca primary. Con total 0 no se muestra; con una sola página, solo el resumen. Bajo 640 px el rango va en su línea. Los límites y la carga usan aria-disabled para no perder el foco."
      >
        <PaginationSamples />
      </Section>

      <Section title="Input" note="Label siempre visible. 36 px de alto en escritorio y 44 px con puntero grueso.">
        <div className={styles.grid}>
          <TextField label="Nombre de la startup" placeholder="Por ejemplo, Nubo" hint="Se muestra a tu fondo." />
          <TextField label="Foco" defaultValue="Nubo" data-force="focus" />
          <TextField label="Deshabilitado" defaultValue="Nubo" disabled />
          <TextField label="Con error" defaultValue="nubo@" error="Escribe un correo válido." />
          <TextAreaField label="Descripción" placeholder="Qué hace tu startup" />
          <SelectField label="Etapa" defaultValue="">
            <option value="" disabled>
              Elige una etapa
            </option>
            <option value="seed">Seed</option>
            <option value="serie-a">Serie A</option>
          </SelectField>
          <SearchField label="Buscar" placeholder="Buscar documentos" />
          <SelectField label="Select con error" defaultValue="" error="Elige una etapa.">
            <option value="" disabled>
              Elige una etapa
            </option>
          </SelectField>
        </div>
      </Section>

      <Section title="Checkbox y Switch" note="Siempre con label visible. Marcado en tinta.">
        <div className={styles.grid}>
          <Checkbox label="Recibir el resumen semanal" checked={checked} onCheckedChange={(v) => setChecked(v === true)} />
          <Checkbox label="Sin marcar" />
          <Checkbox label="Foco" data-force="focus" />
          <Checkbox label="Deshabilitado" disabled checked />
          <Checkbox label="Acepto los términos" error="Tienes que aceptar para seguir." />
          <Switch label="Compartir con el fondo" checked={on} onCheckedChange={setOn} />
          <Switch label="Apagado" />
          <Switch label="Foco" data-force="focus" />
          <Switch label="Deshabilitado" disabled checked />
        </div>
      </Section>

      <Section
        title="FormDialog con selección única"
        note="Tarjetas de RadioGroup: toda la fila pulsable, foco en la tarjeta, alto mínimo de 44 px. El principal usa submitDisabled mientras falta elegir y el cuerpo dice qué falta."
      >
        <FormDialogExample />
      </Section>

      <Section
        title="Diálogo de formulario"
        note="FormDialog con size (ADR-0079): narrow 448, regular 576 y xwide 1120. Encabezado y pie fijos, una sola zona de scroll (el cuerpo), error al pie con role=alert, la X, Escape y Cancelar cierran; el clic fuera no cierra. Los botones abren el componente real."
      >
        <DialogSamples />
      </Section>

      <Section
        title="ConfirmationDialog con cuerpo"
        note="Contenido de bloque entre encabezado y pie (children). El diálogo no pasa de la altura de la ventana: encabezado y pie fijos y solo el cuerpo se desplaza. Con la acción en curso no se cierra y el paso se anuncia."
      >
        <ConfirmationDialogExample />
      </Section>

      <Section title="Composición de referencia" note="Los mismos componentes armados como reference.png para comparar. El saludo usa la display, como pide el skill; en la referencia se ve en Inter. Vacío del componente: StatTile héroe trae su propia tarjeta y no admite las barras dentro, así que el bloque Readiness se arma aquí con las mismas piezas (cifra cursiva, /100 y badge neutro).">
        <div className={styles.shell}>
          <div className={styles.shellSide}>
            <div className={styles.brandRow}>
              Nubo <Badge>Seed</Badge>
            </div>
            <nav aria-label="Ejemplo de barra lateral">
              <NavList>
                <li>
                  <NavItem href="#ds-ref" active>
                    Dashboard
                  </NavItem>
                </li>
                <li>
                  <NavItem href="#ds-ref">Tareas</NavItem>
                </li>
                <li>
                  <NavItem href="#ds-ref">Métricas</NavItem>
                </li>
                <li>
                  <NavItem href="#ds-ref">Reporting</NavItem>
                </li>
                <li>
                  <NavItem href="#ds-ref">Data room</NavItem>
                </li>
              </NavList>
            </nav>
          </div>
          <div className={styles.shellMain}>
            <div className={styles.greetRow}>
              <div>
                <p className={styles.greeting}>Hola, Sofía</p>
                <p className={styles.date}>Martes, 27 de octubre</p>
              </div>
              <Badge variant="context">Bilbao2 · Batch 3 · 2025</Badge>
            </div>
            <div className={styles.dashGrid}>
              <Card titleAs="h3" title="Readiness score">
                <StatTileHero />
                <ProgressGroup>
                  <ProgressBar label="Legal y cap table" value={88} />
                  <ProgressBar label="Financials" value={64} />
                  <ProgressBar label="Tracción y growth" value={71} />
                  <ProgressBar label="Data room" value={75} />
                </ProgressGroup>
              </Card>
              <div className={styles.stack}>
                <StatTile label="Revenue" value="$48.2k" delta={{ text: "+12% vs. sep.", trend: "up" }} />
                <StatTile label="Runway" value="14 meses" context="Burn $39k/mes" />
                <StatTile label="LTV / CAC" value="3.4x" context="Calculada" />
              </div>
            </div>
            <Card titleAs="h3" title="Qué tengo pendiente">
              <TaskList>
                <TaskRow label="Firmar IP assignment de contractors" area="IP y legal" done={false} />
                <TaskRow label="Actualizar cap table fully diluted" area="Cap table" done={false} />
                <TaskRow label="Cargar métricas de septiembre" area="Growth" done={false} />
              </TaskList>
            </Card>
          </div>
        </div>
      </Section>
    </main>
  );
}

const DIALOG_SAMPLES: { size: FormDialogSize; label: string; title: string; description: string; fields: number; withError?: boolean }[] = [
  { size: "narrow", label: "Angosto 448", title: "Cambiar correo", description: "Pocos campos y una sola decisión.", fields: 1 },
  { size: "regular", label: "Regular 576", title: "Nuevo usuario", description: "Formulario de cuatro a siete campos, con un error al pie.", fields: 4, withError: true },
  { size: "xwide", label: "Extra ancho 1120", title: "Nuevo requisito", description: "Formulario largo: campos cortos en fila y el cuerpo con su propio scroll.", fields: 10 },
];

// Pagination (components.md). La primera es interactiva; las demás fijan un estado. Datos de ejemplo.
function PaginationSamples() {
  const [page, setPage] = useState(2);
  const [manyPage, setManyPage] = useState(9);
  const [filtered, setFiltered] = useState(false);
  const noop = () => undefined;
  return (
    <Card>
      <Labeled caption="Interactiva (340 documentos, 50 por página)">
        <Pagination page={page} pageSize={50} total={340} onPageChange={setPage} label="Paginación de ejemplo" />
      </Labeled>
      <Labeled caption="Primera página (Anterior sin acción)">
        <Pagination page={1} pageSize={50} total={340} onPageChange={noop} label="Paginación en la primera página" />
      </Labeled>
      <Labeled caption="Última página (Siguiente sin acción)">
        <Pagination page={7} pageSize={50} total={340} onPageChange={noop} label="Paginación en la última página" />
      </Labeled>
      <Labeled caption="Cargando la página pedida">
        <Pagination page={3} pageSize={50} total={340} onPageChange={noop} loading label="Paginación cargando" />
      </Labeled>
      <Labeled caption="Error al cargar la página">
        <Pagination
          page={3}
          pageSize={50}
          total={340}
          onPageChange={noop}
          error="No pudimos cargar esta página. Prueba de nuevo."
          label="Paginación con error"
        />
      </Labeled>
      <Labeled caption="Una sola página (solo el resumen)">
        <Pagination page={1} pageSize={50} total={12} onPageChange={noop} />
      </Labeled>
      <Labeled caption="Miles (separador de miles y números tabulares)">
        <Pagination page={120} pageSize={50} total={12345} onPageChange={noop} label="Paginación con miles" />
      </Labeled>
      <Labeled caption="Decenas de miles (cuatro cifras de página)">
        <Pagination page={1200} pageSize={50} total={123480} onPageChange={noop} label="Paginación con decenas de miles" />
      </Labeled>
      <Labeled caption="Interactiva con muchas páginas (Anterior no se mueve al cambiar la cantidad de cifras)">
        <Pagination page={manyPage} pageSize={50} total={12345} onPageChange={setManyPage} label="Paginación con muchas páginas" />
      </Labeled>
      <Labeled caption="Interactiva: de varias páginas a una sola (como al buscar)">
        <Button variant="secondary" size="sm" onClick={() => setFiltered((f) => !f)}>
          {filtered ? "Quitar el filtro" : "Filtrar"}
        </Button>
        <Pagination page={filtered ? 1 : 2} pageSize={50} total={filtered ? 12 : 340} onPageChange={noop} label="Paginación al filtrar" />
      </Labeled>
    </Card>
  );
}

function DialogSamples() {
  const [open, setOpen] = useState<FormDialogSize | null>(null);
  const sample = DIALOG_SAMPLES.find((d) => d.size === open) ?? null;
  return (
    <>
      <div className={styles.row}>
        {DIALOG_SAMPLES.map((d) => (
          <Button key={d.size} variant="secondary" onClick={() => setOpen(d.size)}>
            {d.label}
          </Button>
        ))}
      </div>
      {sample && (
        <FormDialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          size={sample.size}
          title={sample.title}
          description={sample.description}
          error={sample.withError ? "No se pudo guardar. Revisa los datos e inténtalo de nuevo." : undefined}
          onSubmit={() => setOpen(null)}
        >
          <div className={styles.grid}>
            {Array.from({ length: sample.fields }, (_, i) => (
              <TextField key={i} label={`Campo ${i + 1}`} placeholder="Dato de ejemplo" />
            ))}
          </div>
        </FormDialog>
      )}
    </>
  );
}

function StatTileHero() {
  // Dentro de una Card con título: solo la cifra, el sufijo y el delta del héroe.
  return (
    <div className={styles.typeSample}>
      <span className={cn(styles.display, styles.dlg)} data-figure="">
        72
      </span>
      <span className={styles.note}>/100</span>
      <Badge
        variant="neutral"
        icon={
          <>
            <ArrowUp aria-hidden="true" />
            <span className="sr-only">Sube: </span>
          </>
        }
      >
        8 pts
      </Badge>
    </div>
  );
}

