import { WORDMARK_PNG_DATA_URL } from "@/lib/brandWordmarkPng";
import { roundsToNoChange } from "./variation";
import { formatMetricNumber, formatNumber, withDollar } from "@/lib/formatAmount";
import { NOT_APPLICABLE_LABEL } from "@/lib/metricApplicability";
import type { NumberFormat } from "@/lib/companySettings";
import tokensCss from "@/styles/tokens.css?raw";
import inter400 from "@fontsource/inter/files/inter-latin-400-normal.woff2?base64";
import inter500 from "@fontsource/inter/files/inter-latin-500-normal.woff2?base64";
import serif400 from "@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2?base64";
import serif400Italic from "@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2?base64";
// Builder del PDF de un reporte, formato horizontal 16:9: portada + una o más slides por sección, con sus KPIs.
// El backend lo convierte a PDF con WeasyPrint, así que todo lo que escribe el usuario pasa por escapeHtml.
//
// El diseño se probó con WeasyPrint 70 (el motor real del backend): las filas de tarjetas son tablas (el grid y el flex
// de WeasyPrint calculan mal el alto de una fila) y el pie va en posición absoluta. Cuántas filas entran en una slide lo decide este archivo (planSlides, con alturas estimadas): el
// número de páginas del PDF es siempre 1 + las slides que arma, y ese mismo número sale en "Página n de N".
//
// Fuera de esta versión (ver backlog.md): gráficos con ejes en el PDF.

export type ReportPdfBlock = {
  name: string;
  unit: string | null;
  current: number | null;
  // Variación porcentual frente al período anterior, null si no hay base.
  change: number | null;
  // Serie de 6 períodos, del más viejo al actual. null = sin dato ese mes.
  spark: (number | null)[];
  // Texto de faltante que arma quien llama ("Sin dato en abril."). La tarjeta sin dato lo imprime en el lugar de la cifra.
  missingLabel: string;
  // El número del período no significa nada (ver metricApplicability): la tarjeta dice "No aplica".
  notApplicable?: boolean;
  // Meses de la serie en los que no aplica: el gráfico los deja en blanco y no los cuenta como "sin dato".
  notApplicableAt?: boolean[];
  // Símbolo con el que se imprime la cifra cuando difiere de la unidad (USD en vivo se ve "$", como en el editor).
  displayUnit?: string;
};

export type ReportPdfSection = {
  title: string;
  subtitle: string | null;
  blocks: ReportPdfBlock[];
  // Nota de la sección. Va en la última slide de la sección, como texto simple.
  notes?: string | null;
};

export type ReportPdfInput = {
  reportName: string;
  companyName: string;
  // Logo de la startup como data URL (base64). null = monograma con iniciales.
  logoDataUrl?: string | null;
  periodLabel: string;
  generatedLabel: string;
  // Versión publicada. null = todavía no se publicó (borrador).
  version?: number | null;
  // Modo "Con datos actualizados": fecha de los datos ("5 de diciembre de 2026"). El pie dice "Datos actualizados al
  // <fecha>" y nunca un número de versión.
  dataAsOfLabel?: string | null;
  // Formato de numeración de la startup. Sin configurar se lee como "es" (el de la plataforma).
  numberFormat?: NumberFormat | null;
  // Mes anterior en texto ("marzo"), para "Sube 4,2% frente a marzo".
  prevPeriodLabel: string;
  sections: ReportPdfSection[];
};

// El PDF usa los mismos tokens que la aplicación: se incrusta tokens.css (modo claro) y todo color, tamaño y
// fuente sale de sus variables. Las fuentes viajan dentro del HTML porque el renderizador no descarga nada.

// Un título más largo que esto baja de tamaño para no partirse en cuatro líneas.
const COVER_TITLE_MAX_BIG = 28;
const COVER_TITLE_MAX_MID = 64;

const CARDS_PER_ROW = 3;

// Escalones de la cifra según su largo en caracteres: --display-md, --display-sm y --text-xl.
const NUM_STEP_MD_MAX = 9;
const NUM_STEP_SM_MAX = 13;
// Desde aquí la cifra puede partirse (no entra ni al tamaño más chico en una línea).
const NUM_WRAP_MIN = 21;

// Medidas estimadas en px de la slide de 16:9 (960x540) con los tokens actuales. No son estilos: sirven para decidir
// cuántas filas entran en una slide. Si cambian los tokens de tipografía o espacio, se vuelven a medir con WeasyPrint
// (ver los casos de la vista previa /dev/pdf).
const EST = {
  slideBottomLimit: 469, // 540 menos pie (24 de borde, 31 de alto) y 16 de aire
  slideTop: 32, // --space-8
  kickerH: 18, // --text-xs por --leading-normal
  titleLineH: 34, // --display-sm por --leading-tight
  titleMarginTop: 4,
  titleCharsPerLine: 56,
  subLineH: 21, // --text-base por --leading-normal
  subMarginTop: 8,
  subCharsPerLine: 100,
  headMarginBottom: 20, // --space-5
  rowGap: 16, // --space-4
  cardChrome: 34, // padding de --space-4 por dos y el borde
  nameLineH: 20, // --text-sm por --leading-normal
  nameCharsPerLine: 32,
  valueLineH: 42, // --display-md por --leading-tight
  valueMarginTop: 4,
  deltaLineH: 18,
  deltaMarginTop: 4,
  deltaCharsPerLine: 38,
  innerW: 243, // ancho útil de una tarjeta
  numEm: 0.46, // ancho de un dígito de la serif en em
  unitCharW: 7.4, // ancho medio de un carácter de la unidad (Inter, --text-base)
  unitGap: 8, // --space-2
  noteMarginTop: 20, // --space-5
  noteLineH: 21,
  noteCharsPerLine: 105,
  noteMaxLinesPreLine: 8,
  missingCharsPerLine: 28,
};
const NUM_SIZE_PX = { 1: 40, 2: 32, 3: 24 } as const;

export function escapeHtml(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatPdfNumber(value: number, numberFormat: NumberFormat | null = null, unit: string | null = null): string {
  const u = unit?.trim() ?? "";
  return formatMetricNumber(value, u.toLowerCase() === "x" ? "x" : u, numberFormat);
}

// Valor con su unidad como en la pantalla: "$84.000", "USD 84.000", "4,2%", "2,5x", "11,4 meses".
// El "$" solo se antepone si la unidad cargada es "$": una unidad "USD" se imprime tal cual.
export function formatPdfValue(value: number, unit: string | null, numberFormat: NumberFormat | null = null): string {
  const n = formatPdfNumber(value, numberFormat, unit);
  const u = unit?.trim() ?? "";
  if (u === "%") return `${n}%`;
  if (u.toLowerCase() === "x") return `${n}x`;
  if (u === "$") return withDollar(n);
  if (u === "USD") return `USD ${n}`;
  return u ? `${n} ${u}` : n;
}

// La tarjeta separa la cifra (serif) de la unidad (Inter). "%", "x" y "$" van pegados a la cifra y un código de moneda
// ("USD") va antes, como en la pantalla ("USD 84.000"). Cualquier otra unidad ("meses", "clientes activos",
// "(sin moneda)") va aparte, en Inter, y puede bajar de línea.
export function formatPdfParts(value: number, unit: string | null, numberFormat: NumberFormat | null = null): { num: string; unit: string | null } {
  const n = formatPdfNumber(value, numberFormat, unit);
  const u = unit?.trim() ?? "";
  if (u === "%") return { num: `${n}%`, unit: null };
  if (u.toLowerCase() === "x") return { num: `${n}x`, unit: null };
  if (u === "$") return { num: withDollar(n), unit: null };
  if (/^[A-Z]{3}$/.test(u)) return { num: `${u} ${n}`, unit: null };
  return { num: n, unit: u || null };
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  if (parts.length === 0) return "?";
  return parts.map((p) => p.charAt(0).toUpperCase()).join("");
}

// Texto de la variación, con la misma redacción que la pantalla.
function deltaText(change: number | null, prevLabel: string, numberFormat: NumberFormat | null): string {
  if (change == null || Number.isNaN(change)) return `Sin dato de ${prevLabel} para comparar`;
  if (roundsToNoChange(change)) return `Sin variación frente a ${prevLabel}`;
  return `${change > 0 ? "Sube" : "Baja"} ${formatNumber(Math.abs(change), numberFormat, 1)}% frente a ${prevLabel}`;
}

// "Sin dato en abril." -> "Sin dato en abril". Solo la primera oración: el resto es texto para la pantalla.
function missingText(block: ReportPdfBlock, periodLabel: string): string {
  const first = block.missingLabel.split(".")[0].trim();
  return first.startsWith("Sin dato") ? first : `Sin dato en ${periodLabel}`;
}

type CardModel =
  | { kind: "value"; name: string; num: string; unit: string | null; step: 1 | 2 | 3; wrap: boolean; delta: string; height: number }
  | { kind: "missing"; name: string; text: string; height: number };

const lines = (chars: number, perLine: number) => Math.max(1, Math.ceil(chars / perLine));

function cardModel(block: ReportPdfBlock, input: ReportPdfInput): CardModel {
  const nameH = lines(block.name.length, EST.nameCharsPerLine) * EST.nameLineH;
  if (block.notApplicable || block.current == null || Number.isNaN(block.current)) {
    const text = block.notApplicable ? NOT_APPLICABLE_LABEL : missingText(block, input.periodLabel);
    const height = EST.cardChrome + nameH + EST.valueMarginTop + lines(text.length, EST.missingCharsPerLine) * EST.valueLineH;
    return { kind: "missing", name: block.name, text, height };
  }
  const { num, unit } = formatPdfParts(block.current, block.displayUnit ?? block.unit, input.numberFormat ?? null);
  const step = num.length <= NUM_STEP_MD_MAX ? 1 : num.length <= NUM_STEP_SM_MAX ? 2 : 3;
  const numW = num.length * EST.numEm * NUM_SIZE_PX[step];
  const wrap = num.length >= NUM_WRAP_MIN && numW > EST.innerW;
  let valueLines = 1;
  if (numW > EST.innerW) valueLines = Math.ceil(numW / EST.innerW) + (unit ? 1 : 0);
  else if (unit && numW + EST.unitGap + unit.length * EST.unitCharW > EST.innerW) valueLines = 1 + lines(unit.length * EST.unitCharW, EST.innerW);
  const delta = deltaText(block.change, input.prevPeriodLabel, input.numberFormat ?? null);
  const height =
    EST.cardChrome + nameH + EST.valueMarginTop + valueLines * EST.valueLineH + EST.deltaMarginTop + lines(delta.length, EST.deltaCharsPerLine) * EST.deltaLineH;
  return { kind: "value", name: block.name, num, unit, step, wrap, delta, height };
}

function cardHtml(card: CardModel): string {
  if (card.kind === "missing") {
    return `<article class="card missing">
  <p class="name">${escapeHtml(card.name)}</p>
  <p class="value none">${escapeHtml(card.text)}</p>
</article>`;
  }
  const numClass = `num s${card.step}${card.wrap ? " wrap" : ""}`;
  const unit = card.unit ? `<span class="unit">${escapeHtml(card.unit)}</span>` : "";
  return `<article class="card">
  <p class="name">${escapeHtml(card.name)}</p>
  <p class="value"><span class="${numClass}">${escapeHtml(card.num)}</span>${unit}</p>
  <p class="delta">${escapeHtml(card.delta)}</p>
</article>`;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type Row = CardModel[];
const rowHeight = (row: Row) => Math.max(...row.map((c) => c.height));
const rowsHeight = (rows: Row[]) => rows.reduce((sum, r, i) => sum + rowHeight(r) + (i > 0 ? EST.rowGap : 0), 0);

// Una sección ocupa una o más slides. Las siguientes llevan "(continuación)" en el título. La nota va en la última.
type SectionSlide = { title: string; subtitle: string | null; rows: Row[]; note: string | null; empty: boolean };

// Nota normalizada y su alto estimado. Con muchos saltos de línea se junta en un solo párrafo: una nota llega a 500
// caracteres y así nunca pasa de seis líneas.
function noteInfo(raw: string | null | undefined): { text: string; height: number } | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const perLine = (t: string) => t.split("\n").reduce((n, l) => n + lines(l.length, EST.noteCharsPerLine), 0);
  const text = perLine(trimmed) > EST.noteMaxLinesPreLine ? trimmed.replace(/\s*\n\s*/g, " ") : trimmed;
  return { text, height: EST.noteMarginTop + perLine(text) * EST.noteLineH };
}

// Alto que ocupa el encabezado de una slide (rótulo, título y subtítulo) más el aire hasta el contenido.
function headHeight(title: string, subtitle: string | null): number {
  const sub = subtitle ? EST.subMarginTop + lines(subtitle.length, EST.subCharsPerLine) * EST.subLineH : 0;
  return EST.slideTop + EST.kickerH + EST.titleMarginTop + lines(title.length, EST.titleCharsPerLine) * EST.titleLineH + sub + EST.headMarginBottom;
}

function sectionSlides(section: ReportPdfSection, input: ReportPdfInput): SectionSlide[] {
  const rows = chunk(section.blocks.map((b) => cardModel(b, input)), CARDS_PER_ROW);
  const note = noteInfo(section.notes);
  const titleOf = (i: number) => (i === 0 ? section.title : `${section.title} (continuación)`);
  const subOf = (i: number) => (i === 0 ? section.subtitle : null);
  const room = (i: number) => EST.slideBottomLimit - headHeight(titleOf(i), subOf(i));

  if (rows.length === 0) return [{ title: section.title, subtitle: section.subtitle, rows: [], note: note?.text ?? null, empty: true }];

  // 1) Filas en orden, tantas por slide como entren.
  const groups: Row[][] = [[]];
  for (const row of rows) {
    const cur = groups[groups.length - 1];
    if (cur.length > 0 && rowsHeight([...cur, row]) > room(groups.length - 1)) groups.push([row]);
    else cur.push(row);
  }

  // 2) Una tarjeta sola no queda en una slide casi vacía: la anterior le cede su última tarjeta.
  const last = groups[groups.length - 1];
  const prev = groups.length > 1 ? groups[groups.length - 2] : null;
  if (prev && last.length === 1 && last[0].length === 1) {
    const prevLast = prev[prev.length - 1];
    if (prevLast.length === CARDS_PER_ROW) last[0] = [prevLast.pop() as CardModel, last[0][0]];
  }

  // 3) La nota va en la última slide. Si no entra con las tarjetas de esa slide, las filas anteriores de esa slide
  // pasan a una slide propia; si ni la última fila deja lugar, la nota va sola en una slide más.
  const withNote = groups.map((rowsOfSlide) => ({ rows: rowsOfSlide, note: null as string | null }));
  if (note) {
    for (;;) {
      const idx = withNote.length - 1;
      const slide = withNote[idx];
      if (rowsHeight(slide.rows) + note.height <= room(idx)) {
        slide.note = note.text;
        break;
      }
      if (slide.rows.length > 1) {
        const tail = slide.rows.pop() as Row;
        withNote.push({ rows: [tail], note: null });
        continue;
      }
      withNote.push({ rows: [], note: note.text });
      break;
    }
  }
  return withNote.map((s, i) => ({ title: titleOf(i), subtitle: subOf(i), rows: s.rows, note: s.note, empty: false }));
}

function versionLabelOf(input: ReportPdfInput): string {
  if (input.dataAsOfLabel) return `Datos actualizados al ${input.dataAsOfLabel}`;
  return input.version != null ? `Versión ${input.version}` : "Borrador";
}

function footerHtml(input: ReportPdfInput, page: number, total: number): string {
  return `<footer class="footer"><span><img class="wordmark" src="${WORDMARK_PNG_DATA_URL}" alt="CloudValley"></span><span>${escapeHtml(versionLabelOf(input))} · Página ${page} de ${total}</span></footer>`;
}

function coverHtml(input: ReportPdfInput, page: number, total: number): string {
  const titleSize = input.reportName.length > COVER_TITLE_MAX_MID ? " xlong" : input.reportName.length > COVER_TITLE_MAX_BIG ? " long" : "";
  return `<section class="slide cover">
  <div class="cover-top">
    ${
      input.logoDataUrl
        ? `<img class="logo" src="${escapeHtml(input.logoDataUrl)}" alt="">`
        : `<span class="mono" aria-hidden="true">${escapeHtml(initialsOf(input.companyName))}</span>`
    }
    <p class="company">${escapeHtml(input.companyName)}</p>
  </div>
  <h1 class="cover-title${titleSize}">${escapeHtml(input.reportName)}</h1>
  <div class="cover-meta">
    <span class="pill">${escapeHtml(input.periodLabel)}</span>
    <p class="small">Generado el ${escapeHtml(input.generatedLabel)}</p>
  </div>
  ${footerHtml(input, page, total)}
</section>`;
}

function sectionSlideHtml(slide: SectionSlide, input: ReportPdfInput, page: number, total: number): string {
  const rows = slide.rows
    .map((row) => {
      const slots = Array.from({ length: CARDS_PER_ROW - row.length }, () => `<div class="slot"></div>`).join("");
      return `<div class="row">${row.map(cardHtml).join("")}${slots}</div>`;
    })
    .join("\n");
  return `<section class="slide">
  <header class="head">
    <p class="kicker">${escapeHtml(input.companyName)} · ${escapeHtml(input.periodLabel)}</p>
    <h2>${escapeHtml(slide.title)}</h2>
    ${slide.subtitle ? `<p class="sub">${escapeHtml(slide.subtitle)}</p>` : ""}
  </header>
  ${slide.empty ? `<p class="empty">Esta sección todavía no tiene métricas.</p>` : rows}
  ${slide.note ? `<p class="note-text">${escapeHtml(slide.note)}</p>` : ""}
  ${footerHtml(input, page, total)}
</section>`;
}

// Los descriptores de @font-face no aceptan var(): son el único lugar donde el nombre de la fuente va escrito. Deben
// coincidir con la primera familia de --font-sans y --font-display (hay una prueba que lo comprueba).
export const FONT_FACES = `
@font-face { font-family: "Inter"; font-weight: 400; font-style: normal; src: url(${inter400}) format("woff2"); }
@font-face { font-family: "Inter"; font-weight: 500; font-style: normal; src: url(${inter500}) format("woff2"); }
@font-face { font-family: "Instrument Serif"; font-weight: 400; font-style: normal; src: url(${serif400}) format("woff2"); }
@font-face { font-family: "Instrument Serif"; font-weight: 400; font-style: italic; src: url(${serif400Italic}) format("woff2"); }
`;

// `@page { size }` no acepta var(): el tamaño se lee de --pdf-w y --pdf-h del tokens.css incrustado. Si faltan, falla:
// un tamaño de página escrito a mano aparte de los tokens se desfasaría sin avisar.
export function pdfPageSizeFromTokens(css: string): string {
  const w = /--pdf-w:\s*([0-9.]+px)/.exec(css)?.[1];
  const h = /--pdf-h:\s*([0-9.]+px)/.exec(css)?.[1];
  if (!w || !h) throw new Error("reportPdf: tokens.css no define --pdf-w y --pdf-h, no se puede fijar el tamaño de página.");
  return `${w} ${h}`;
}

// Diseño: poco color y mucho aire. El acento solo aparece en el logo de CloudValley; las cifras van en Instrument Serif
// y todo lo demás en Inter. El delta es neutro (nunca verde ni rojo según el signo). Filas de tarjetas como tablas de
// tres celdas de ancho fijo: alto igual en toda la fila. El pie va en posición absoluta, al fondo de la slide.
const PDF_CSS = `
* { box-sizing: border-box; }
body { margin: 0; color: var(--text); font-family: var(--font-sans); font-size: var(--text-base); line-height: var(--leading-normal); background: var(--bg); -webkit-font-smoothing: antialiased; }
h1, h2 { font-family: var(--font-display); font-style: italic; font-weight: 400; letter-spacing: var(--tracking-heading); line-height: var(--leading-tight); margin: 0; }
h2 { font-size: var(--display-sm); margin-top: var(--space-1); overflow-wrap: anywhere; }
p { margin: 0; }
.slide { position: relative; width: var(--pdf-w); height: var(--pdf-h); padding: var(--space-8) var(--space-12) 0; background: var(--bg); overflow: hidden; break-after: page; page-break-after: always; }
.slide:last-child { break-after: auto; page-break-after: auto; }
.head { margin-bottom: var(--space-5); }
.kicker { font-size: var(--text-xs); color: var(--text-muted); overflow-wrap: anywhere; }
.sub { font-size: var(--text-base); color: var(--text-secondary); margin-top: var(--space-2); }
.small { font-size: var(--text-sm); color: var(--text-secondary); }
.cover { padding-top: var(--space-12); }
.cover-top { display: flex; align-items: center; gap: var(--space-4); }
.company { flex: 1 1 auto; min-width: 0; font-size: var(--text-md); font-weight: 500; color: var(--text); overflow-wrap: anywhere; }
.cover-title { margin-top: calc(var(--space-12) + var(--space-6)); font-size: var(--display-lg); overflow-wrap: anywhere; }
.cover-title.long { font-size: var(--display-md); }
.cover-title.xlong { font-size: var(--display-sm); }
.cover-meta { display: flex; align-items: center; gap: var(--space-4); margin-top: var(--space-6); }
.logo { display: block; width: auto; height: auto; max-height: var(--pdf-logo-max-h); max-width: var(--pdf-logo-max-w); object-fit: contain; flex-shrink: 0; }
.mono { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: var(--pdf-logo-max-h); height: var(--pdf-logo-max-h); border: var(--border-width) solid var(--monogram-border); border-radius: var(--monogram-radius); background: var(--monogram-bg); color: var(--monogram-text); font-size: var(--text-md); font-weight: 500; }
.pill { display: inline-block; font-size: var(--text-sm); font-weight: 500; padding: var(--space-1) var(--space-3); border-radius: var(--pill-radius); background: var(--pill-bg); color: var(--pill-text); }
.row { display: table; table-layout: fixed; width: calc(100% + 2 * var(--space-4)); margin-left: calc(-1 * var(--space-4)); border-spacing: var(--space-4) 0; }
.row + .row { margin-top: var(--space-4); }
.card, .slot { display: table-cell; vertical-align: top; }
.card { border: var(--border-width) solid var(--border); border-radius: var(--card-radius); padding: var(--space-4); background: var(--surface-card); }
.slot { visibility: hidden; border: var(--border-width) solid transparent; padding: var(--space-4); }
.name { font-size: var(--text-sm); color: var(--text-secondary); overflow-wrap: anywhere; }
.value { font-family: var(--font-display); font-size: var(--display-md); font-weight: 400; line-height: calc(var(--display-md) * var(--leading-tight)); letter-spacing: var(--tracking-heading); font-variant-numeric: tabular-nums; margin-top: var(--space-1); }
.num { white-space: nowrap; line-height: var(--leading-tight); }
.num.s2 { font-size: var(--display-sm); }
.num.s3 { font-size: var(--text-xl); }
.num.wrap { white-space: normal; overflow-wrap: anywhere; }
.unit { display: inline-block; font-family: var(--font-sans); font-size: var(--text-base); line-height: var(--leading-normal); letter-spacing: var(--tracking-ui); color: var(--text-secondary); margin-left: var(--space-2); }
.value.none { font-family: var(--font-sans); font-size: var(--text-md); letter-spacing: var(--tracking-ui); color: var(--text-muted); }
.delta { font-size: var(--text-xs); color: var(--text-secondary); margin-top: var(--space-1); }
.empty { font-size: var(--text-base); color: var(--text-secondary); }
.note-text { font-size: var(--text-base); line-height: var(--leading-normal); margin-top: var(--space-5); white-space: pre-line; overflow-wrap: anywhere; }
.footer { position: absolute; left: var(--space-12); right: var(--space-12); bottom: var(--space-6); display: flex; justify-content: space-between; align-items: center; font-size: var(--text-xs); color: var(--text-muted); padding-top: var(--space-3); border-top: var(--border-width) solid var(--border); }
.wordmark { display: block; height: var(--space-4); width: auto; }
`;

// `tokens` solo se pasa en las pruebas: con Vitest `?raw` de un .css llega vacío.
export function buildReportPdfHtml(input: ReportPdfInput, tokens: string = tokensCss): string {
  const slides = input.sections.flatMap((s) => sectionSlides(s, input));
  const total = 1 + Math.max(slides.length, 1);
  const cover = coverHtml(input, 1, total);
  const body = slides.length
    ? slides.map((slide, i) => sectionSlideHtml(slide, input, i + 2, total)).join("\n")
    : `<section class="slide"><p class="empty">Este reporte todavía no tiene secciones.</p>${footerHtml(input, 2, total)}</section>`;
  // En Vitest tokens.css llega vacío: ahí no hay tamaño que leer. En el build y en desarrollo, si falta, falla.
  const pageSize = tokens.trim() === "" && import.meta.env.MODE === "test" ? null : pdfPageSizeFromTokens(tokens);

  return `<!doctype html>
<html lang="es-AR">
<head>
<title>${escapeHtml(input.reportName)}</title>
<style>${FONT_FACES}${tokens}
@page { ${pageSize ? `size: ${pageSize}; ` : ""}margin: 0; }${PDF_CSS}</style>
</head>
<body>
${cover}
${body}
</body>
</html>`;
}
