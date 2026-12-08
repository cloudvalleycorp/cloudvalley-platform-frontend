import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildReportPdfHtml, escapeHtml, formatPdfParts, formatPdfValue, FONT_FACES, pdfPageSizeFromTokens, type ReportPdfBlock, type ReportPdfInput } from "@/lib/reportPdf";

// Con Vitest `?raw` de un .css llega vacío: los tokens reales se leen del disco.
const DISK_TOKENS = readFileSync(resolve(__dirname, "../styles/tokens.css"), "utf8");

describe("escapeHtml", () => {
  it("un valor ausente se convierte en texto vacío, nunca en 'undefined'", () => {
    expect(escapeHtml(undefined)).toBe("");
    expect(escapeHtml(null)).toBe("");
  });

  it("escapa los caracteres que rompen el documento", () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'y'`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;"
    );
  });
});

describe("buildReportPdfHtml logo", () => {
  const base = { reportName: "Board", companyName: "Maritos V3", periodLabel: "abril 2026", generatedLabel: "4 de octubre de 2026", prevPeriodLabel: "marzo", sections: [] };

  it("con logo usa la imagen en data URL, sin monograma", () => {
    const html = buildReportPdfHtml({ ...base, logoDataUrl: "data:image/png;base64,AAAA" });
    expect(html).toContain('<img class="logo" src="data:image/png;base64,AAAA"');
    expect(html).not.toContain('class="mono"');
  });

  it("sin logo cae al monograma con iniciales", () => {
    const html = buildReportPdfHtml({ ...base, logoDataUrl: null });
    expect(html).toContain('class="mono"');
    expect(html).toContain(">MV<");
  });
});

describe("buildReportPdfHtml", () => {
  const html = buildReportPdfHtml({
    reportName: `Board <img src=x onerror=alert(1)>`,
    companyName: "Maritos V3",
    periodLabel: "abril 2026",
    generatedLabel: "3 de octubre de 2026",
    prevPeriodLabel: "marzo",
    sections: [
      {
        title: "Ingresos",
        subtitle: null,
        blocks: [
          { name: "MRR", unit: "$", current: 1200, change: 12.5, spark: [1000, null, 1100, 1150, 1180, 1200], missingLabel: "Sin dato en abril 2026" },
          { name: "Churn", unit: "%", current: null, change: null, spark: [null, null, null, null, null, null], missingLabel: "Sin dato en abril 2026" },
        ],
      },
    ],
  });

  it("es un documento autocontenido: sin scripts ni recursos externos", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/http/i);
    expect(html).not.toMatch(/<link/i);
    // Las cuatro fuentes viajan embebidas como woff2 en base64 (plugin cv-font-data-uri) y no hay ninguna otra url().
    expect(html.match(/url\(data:font\/woff2;base64,/g) ?? []).toHaveLength(4);
    expect(html.match(/url\(/g) ?? []).toHaveLength(4);
  });

  it("escapa el nombre del reporte y no deja pasar HTML inyectado", () => {
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("Board &lt;img src=x onerror=alert(1)&gt;");
  });

  it("muestra el faltante como 'Sin dato en <período>' y nunca un cero inventado", () => {
    expect(html).toContain("Sin dato en abril 2026</p>");
    expect(html).not.toMatch(/class="value">0</);
  });

  it("escribe la variación en palabras con coma decimal, como la pantalla", () => {
    expect(html).toContain("Sube 12,5% frente a marzo");
  });
});

// Correcciones del rediseño (ADR-0051). Cada prueba habría fallado con el borrador anterior.
const redesignBase: ReportPdfInput = {
  reportName: "Board abril",
  companyName: "Acme Robotics",
  periodLabel: "abril 2026",
  generatedLabel: "5 de diciembre de 2026",
  prevPeriodLabel: "marzo",
  sections: [],
};

function block(name: string, over: Partial<ReportPdfBlock> = {}): ReportPdfBlock {
  return { name, unit: "$", current: 100, change: 5, spark: [], missingLabel: "x", ...over };
}

function withSection(blocks: ReportPdfBlock[], notes?: string | null, input: Partial<ReportPdfInput> = {}) {
  return buildReportPdfHtml({ ...redesignBase, ...input, sections: [{ title: "Ingresos", subtitle: null, blocks, notes }] });
}

describe("formatPdfValue", () => {
  it("USD se imprime 'USD 84.000' y no '$84.000'", () => {
    expect(formatPdfValue(84000, "USD")).toBe("USD 84.000");
  });
  it("solo la unidad '$' antepone el signo", () => {
    expect(formatPdfValue(84000, "$")).toBe("$84.000");
  });
  it("% y x van pegados a la cifra", () => {
    expect(formatPdfValue(4.2, "%")).toBe("4,2%");
    expect(formatPdfValue(2.5, "x")).toBe("2,5x");
  });
  it("otras unidades van con espacio y sin unidad queda el número", () => {
    expect(formatPdfValue(11.4, "meses")).toBe("11,4 meses");
    expect(formatPdfValue(7, null)).toBe("7");
  });
});

describe("cifras", () => {
  it("la cifra no se parte: nowrap y sin overflow-wrap en la cifra normal", () => {
    const html = withSection([block("MRR")]);
    expect(html).toMatch(/\.num \{[^}]*white-space: nowrap/);
    expect(html).not.toMatch(/\.value \{[^}]*overflow-wrap/);
  });
  it("el alto de línea de .value es fijo, así las tarjetas de una fila quedan alineadas", () => {
    const html = withSection([block("MRR")]);
    expect(html).toMatch(/\.value \{[^}]*line-height: calc\(var\(--display-md\) \* var\(--leading-tight\)\)/);
  });
  it("escalones según el largo: display-md, display-sm y text-xl", () => {
    const corto = withSection([block("MRR", { unit: null, current: 312 })]);
    expect(corto).toContain('class="num s1"');
    const medio = withSection([block("Caja", { unit: null, current: 123456789.5 })]); // 13 caracteres
    expect(medio).toContain('class="num s2"');
    const largo = withSection([block("Caja", { unit: "$", current: 1234567890123.45 })]); // 22 caracteres
    expect(largo).toContain('class="num s3"');
    expect(largo).toMatch(/\.num\.s2 \{ font-size: var\(--display-sm\)/);
    expect(largo).toMatch(/\.num\.s3 \{ font-size: var\(--text-xl\)/);
  });
  it("la unidad libre larga va en su propio elemento, en Inter y --text-secondary, y puede bajar de línea", () => {
    const html = withSection([block("Clientes", { unit: "clientes activos", current: 12345678.9 })]);
    expect(html).toContain('<span class="num s2">12.345.678,9</span><span class="unit">clientes activos</span>');
    expect(html).toMatch(/\.unit \{[^}]*font-family: var\(--font-sans\)[^}]*font-size: var\(--text-base\)[^}]*color: var\(--text-secondary\)/);
    expect(html).not.toMatch(/\.unit \{[^}]*white-space: nowrap/);
  });
  it("una unidad de más de 15 caracteres no queda dentro del número", () => {
    const unidad = "dólares estadounidenses";
    expect(unidad.length).toBeGreaterThan(15);
    const html = withSection([block("Caja", { unit: unidad, current: 1234567.5 })]);
    expect(html).toContain(`<span class="unit">${unidad}</span>`);
    expect(html).not.toContain(`1.234.567,5 ${unidad}`);
  });
  it("una cifra que no entra ni al tamaño más chico puede partirse en lugar de salirse de la tarjeta", () => {
    const html = withSection([block("Caja", { unit: "$", current: 1.2345678901234567e19 })]);
    expect(html).toContain('class="num s3 wrap"');
    expect(html).toMatch(/\.num\.wrap \{[^}]*overflow-wrap: anywhere/);
  });
});

describe("formatPdfParts", () => {
  it("%, x y $ van pegados a la cifra; el resto es unidad aparte", () => {
    expect(formatPdfParts(4.2, "%")).toEqual({ num: "4,2%", unit: null });
    expect(formatPdfParts(2.5, "x")).toEqual({ num: "2,5x", unit: null });
    expect(formatPdfParts(84000, "$")).toEqual({ num: "$84.000", unit: null });
    expect(formatPdfParts(84000, "USD")).toEqual({ num: "USD 84.000", unit: null });
    expect(formatPdfParts(84000, "(sin moneda)")).toEqual({ num: "84.000", unit: "(sin moneda)" });
    expect(formatPdfParts(7, null)).toEqual({ num: "7", unit: null });
  });
  it("respeta el formato numérico de la startup", () => {
    expect(formatPdfParts(1234567.5, "USD", "en")).toEqual({ num: "USD 1,234,567.5", unit: null });
    expect(formatPdfParts(1234567.5, "USD", "es")).toEqual({ num: "USD 1.234.567,5", unit: null });
  });
});

describe("formato numérico de la startup en el PDF", () => {
  it("en: coma de miles y punto decimal, también en la variación", () => {
    const html = withSection([block("MRR", { unit: "$", current: 1234567.5, change: 4.2 })], null, { numberFormat: "en" });
    expect(html).toContain("$1,234,567.5");
    expect(html).toContain("Sube 4.2% frente a marzo");
  });
  it("sin formato configurado se lee como es", () => {
    const html = withSection([block("MRR", { unit: "$", current: 1234567.5, change: 4.2 })]);
    expect(html).toContain("$1.234.567,5");
    expect(html).toContain("Sube 4,2% frente a marzo");
  });
});

describe("slide con nota", () => {
  const seis = Array.from({ length: 6 }, (_, i) => block(`KPI ${i + 1}`));
  const NOTA_LARGA = "Cerramos abril con el MRR por encima del plan. ".repeat(10).slice(0, 500);
  const slidesOf = (html: string) => html.split('<section class="slide">').slice(1);

  it("una nota larga limita la última slide a 3 tarjetas y va en esa última slide", () => {
    const html = withSection(seis, NOTA_LARGA);
    const [first, second] = slidesOf(html);
    expect(first.match(/class="card"/g)).toHaveLength(3);
    expect(second.match(/class="card"/g)).toHaveLength(3);
    expect(first).not.toContain("Cerramos abril");
    expect(second).toContain("Cerramos abril");
    expect(second).toContain("Ingresos (continuación)");
  });
  it("una nota corta deja las seis tarjetas en una sola slide", () => {
    const html = withSection(seis, "Una nota");
    expect(html).not.toContain("(continuación)");
    expect(html).toContain("Una nota");
  });
  it("sin nota seis tarjetas siguen en una slide", () => {
    expect(withSection(seis)).not.toContain("(continuación)");
  });
  it("no deja una tarjeta sola en la última slide", () => {
    const siete = Array.from({ length: 7 }, (_, i) => block(`KPI ${i + 1}`));
    const html = withSection(siete);
    const [first, second] = slidesOf(html);
    expect(first.match(/class="card"/g)).toHaveLength(5);
    expect(second.match(/class="card"/g)).toHaveLength(2);
  });
  it("el pie va en posición absoluta al fondo y no hay grid ni margin-top: auto", () => {
    const html = withSection(seis);
    expect(html).toMatch(/\.footer \{ position: absolute;[^}]*bottom: var\(--space-6\)/);
    expect(html).not.toMatch(/display: grid/);
    expect(html).not.toContain("margin-top: auto");
  });
  it("la nota es texto simple: sin rótulo 'Comentario de la startup' ni fondo", () => {
    const html = withSection([block("MRR")], "Una nota");
    expect(html).not.toContain("Comentario de la startup");
    expect(html).toContain('<p class="note-text">Una nota</p>');
    expect(html).not.toMatch(/\.note-text \{[^}]*background/);
  });
  it("una nota con muchos saltos de línea se junta en un párrafo", () => {
    const html = withSection([block("MRR")], Array.from({ length: 60 }, (_, i) => `l${i}`).join("\n"));
    expect(html).not.toMatch(/l1\nl2/);
  });
});

describe("tarjeta de dato faltante", () => {
  const html = withSection([block("Churn", { current: null, change: null, missingLabel: "Sin dato en abril. El fondo lo ve así hasta que se cargue." })]);
  it("tiene la misma estructura que las demás: nombre y 'Sin dato en <mes>' donde va la cifra", () => {
    expect(html).toContain('<article class="card missing">');
    expect(html).toContain('<p class="name">Churn</p>');
    expect(html).toContain('<p class="value none">Sin dato en abril</p>');
  });
  it("sin texto de faltante usa el período del reporte", () => {
    const h = withSection([block("Churn", { current: null, change: null, missingLabel: "" })]);
    expect(h).toContain('<p class="value none">Sin dato en abril 2026</p>');
  });
  it("no repite el texto largo ni usa borde punteado", () => {
    expect(html).not.toContain("El fondo lo ve así");
    expect(html).not.toContain("dashed");
  });
  it("'Sin dato' va en --text-muted", () => {
    expect(html).toMatch(/\.value\.none \{[^}]*color: var\(--text-muted\)/);
  });
});

describe("rótulos, versión y comparación", () => {
  it("el rótulo superior es 'Startup · Período' y no repite el nombre del reporte en las slides interiores", () => {
    const html = withSection([block("MRR")]);
    const inner = html.split('<section class="slide">')[1];
    expect(inner).toContain('<p class="kicker">Acme Robotics · abril 2026</p>');
    expect(inner).not.toContain("Board abril");
    expect(html).not.toMatch(/\.kicker \{[^}]*uppercase/);
  });
  it("cada página lleva 'Borrador' o 'Versión N' en el pie", () => {
    const borrador = withSection([block("MRR")]);
    expect(borrador.match(/Borrador · Página \d de \d/g)).toHaveLength(2);
    const publicado = withSection([block("MRR")], null, { version: 3 });
    expect(publicado.match(/Versión 3 · Página \d de \d/g)).toHaveLength(2);
  });
  it("sin período anterior dice contra qué no puede comparar", () => {
    const html = withSection([block("MRR", { change: null })]);
    expect(html).toContain("Sin dato de marzo para comparar");
  });
  it("con datos actualizados el pie dice 'Datos actualizados al <fecha>' y nunca 'Versión N'", () => {
    const html = withSection([block("MRR")], null, { version: 3, dataAsOfLabel: "5 de diciembre de 2026" });
    expect(html.match(/Datos actualizados al 5 de diciembre de 2026 · Página \d de \d/g)).toHaveLength(2);
    expect(html).not.toContain("Versión 3");
    expect(html).not.toContain("Borrador");
  });
  it("la portada no repite 'Borrador' ni 'Versión': el estado va solo en el pie", () => {
    const html = withSection([block("MRR")], null, { version: 3 });
    const cover = html.split('<section class="slide">')[0];
    expect(cover.match(/Versión 3/g)).toHaveLength(1);
    expect(cover).toContain("Generado el 5 de diciembre de 2026");
    expect(cover).not.toContain("Versión 3 · Generado");
    const borrador = withSection([block("MRR")]).split('<section class="slide">')[0];
    expect(borrador.match(/Borrador/g)).toHaveLength(1);
  });
});

describe("portada", () => {
  const html = withSection([block("MRR")]);
  it("el nombre de la startup va en --text-md, peso 500 y color --text", () => {
    expect(html).toMatch(/\.company \{[^}]*font-size: var\(--text-md\)[^}]*font-weight: 500[^}]*color: var\(--text\)/);
  });
  it("el logo entra en una caja de tokens sin alto fijo: ancho y alto automáticos, máximos y contain", () => {
    expect(html).toMatch(/\.logo \{[^}]*width: auto; height: auto; max-height: var\(--pdf-logo-max-h\); max-width: var\(--pdf-logo-max-w\); object-fit: contain/);
  });
  it("el monograma usa los tokens --monogram-* y la caja del logo", () => {
    expect(html).toMatch(
      /\.mono \{[^}]*width: var\(--pdf-logo-max-h\); height: var\(--pdf-logo-max-h\); border: var\(--border-width\) solid var\(--monogram-border\); border-radius: var\(--monogram-radius\); background: var\(--monogram-bg\); color: var\(--monogram-text\); font-size: var\(--text-md\)/,
    );
  });
  it("un título largo baja de tamaño con escalones de tokens", () => {
    const largo = buildReportPdfHtml({ ...redesignBase, reportName: "x".repeat(40) });
    expect(largo).toContain('class="cover-title long"');
    const enorme = buildReportPdfHtml({ ...redesignBase, reportName: "x".repeat(90) });
    expect(enorme).toContain('class="cover-title xlong"');
    expect(html).toContain('class="cover-title"');
  });
});

describe("tamaño de página y fuentes desde los tokens", () => {
  it("@page toma su tamaño de --pdf-w y --pdf-h del tokens.css", () => {
    const html = buildReportPdfHtml({ ...redesignBase, sections: [] }, DISK_TOKENS);
    const w = /--pdf-w:\s*([0-9.]+px)/.exec(DISK_TOKENS)?.[1];
    const h = /--pdf-h:\s*([0-9.]+px)/.exec(DISK_TOKENS)?.[1];
    expect(w).toBeTruthy();
    expect(h).toBeTruthy();
    expect(html).toContain(`@page { size: ${w} ${h}; margin: 0; }`);
  });
  it("sin --pdf-w o --pdf-h falla en lugar de inventar un tamaño", () => {
    expect(() => buildReportPdfHtml({ ...redesignBase, sections: [] }, ":root { --pdf-w:960px; }")).toThrow(/--pdf-w y --pdf-h/);
    expect(() => buildReportPdfHtml({ ...redesignBase, sections: [] }, "body { color: red; }")).toThrow();
    expect(() => pdfPageSizeFromTokens("")).toThrow();
  });
  it("el CSS no escribe px ni rem fuera de los tokens", () => {
    const html = buildReportPdfHtml({ ...redesignBase, sections: [{ title: "Ingresos", subtitle: null, blocks: [block("MRR")] }] });
    const css = html.slice(html.indexOf("</style>") - 6000, html.indexOf("</style>")).replace(/data:font[^)]*/g, "");
    expect(css).not.toMatch(/:\s*-?[0-9.]+(px|rem|em)\b/);
  });
  it("los nombres de @font-face coinciden con la primera familia de --font-sans y --font-display", () => {
    const first = (token: string) => new RegExp(`--${token}:\\s*"?([^",;]+)"?`).exec(DISK_TOKENS)?.[1].trim();
    const sans = first("font-sans");
    const display = first("font-display");
    expect(sans).toBe("Inter");
    expect(display).toBe("Instrument Serif");
    const families = new Set([...FONT_FACES.matchAll(/font-family:\s*"([^"]+)"/g)].map((m) => m[1]));
    expect(families).toEqual(new Set([sans, display]));
  });
});
