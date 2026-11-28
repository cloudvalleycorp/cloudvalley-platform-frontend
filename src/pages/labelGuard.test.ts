import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

// Etiquetas que la decisión D49 sacó de la interfaz y rótulos de autoría de IA que D48 prohibió.
// Se mantienen, por decisión expresa, el aviso previo del envío a un modelo externo (D36)
// y el indicador de uso de IA del encabezado (D40): no coinciden con ninguno de estos patrones.
const PROHIBIDOS: { nombre: string; patron: RegExp }[] = [
  // "Planillas con IA (premium)" es el nombre del plan en el panel del admin (D62), y "Tu plan" (D90) nombra la lectura de
  // "planillas y archivos con IA" y la "carga nueva con IA" que Premium suma: describen una función, no la autoría de un texto.
  { nombre: "rótulo de autoría de IA (D48)", patron: /(?<!Planillas |archivos |carga nueva |cargar )con IA\b/ },
  { nombre: "porcentaje de confianza (D49)", patron: /de confianza/ },
  { nombre: "Muy desactualizada en una carga puntual (D49)", patron: /Muy desactualizada/ },
  { nombre: "Aplicada como etiqueta del historial (D49)", patron: /\bAplicada\b/ },
  { nombre: "Frescura (jerga, D49)", patron: /\bFrescura\b/ },
  { nombre: "MANUAL_FORM a la vista", patron: /\bMANUAL_FORM\b/ },
  { nombre: "WORKBOOK_IMPORT a la vista", patron: /\bWORKBOOK_IMPORT\b/ },
  { nombre: "WORKBOOK_UNDO a la vista", patron: /\bWORKBOOK_UNDO\b/ },
  // Veto global a propósito: la acción de conectar vive en el detalle de la métrica, no en ninguna fila.
  { nombre: "Conectar fuente (D49)", patron: /Conectar fuente/ },
  { nombre: "Cárgalo en Fuentes (M31)", patron: /Cárgalo en Fuentes/ },
  { nombre: "Conectalo a una fuente (M31)", patron: /Conectalo a una fuente/ },
];

// Las líneas del aviso previo al modelo externo (D36) pueden nombrar a la IA.
const EXCEPCION = /modelo externo/;

const SRC = join(__dirname, "..");

function archivos(dir: string, out: string[] = []): string[] {
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    const rel = relative(SRC, ruta).split(sep).join("/");
    if (statSync(ruta).isDirectory()) {
      if (rel === "redesign" || rel === "test") continue;
      archivos(ruta, out);
    } else if (/\.(ts|tsx)$/.test(nombre) && !/\.test\.(ts|tsx)$/.test(nombre)) {
      out.push(ruta);
    }
  }
  return out;
}

// Los comentarios cuentan la historia del código y pueden nombrar lo que se quitó.
function sinComentarios(texto: string): string {
  // El `/*` de un comentario nunca va pegado a una palabra o a `/` (así `accept="image/*"` no cuenta).
  return texto
    .replace(/(^|[\s{(;,])\/\*[\s\S]*?\*\//g, (m, pre: string) => pre + m.slice(pre.length).replace(/[^\n]/g, " "))
    .replace(/(^|\s)\/\/.*$/gm, "$1");
}

export function infracciones(texto: string): string[] {
  const salida: string[] = [];
  sinComentarios(texto)
    .split("\n")
    .forEach((linea, i) => {
      if (EXCEPCION.test(linea)) return;
      for (const { nombre, patron } of PROHIBIDOS) if (patron.test(linea)) salida.push(`línea ${i + 1}: ${nombre}`);
    });
  return salida;
}

describe("etiquetas y rótulos de IA", () => {
  it("ninguna pantalla ni componente vuelve a mostrar los textos retirados", () => {
    const encontrados = archivos(SRC).flatMap((f) => infracciones(readFileSync(f, "utf8")).map((d) => `${relative(SRC, f)} ${d}`));
    expect(encontrados, encontrados.join("\n")).toEqual([]);
  });
});

describe("patrones del guardia", () => {
  it("atrapa cada texto prohibido", () => {
    for (const texto of [
      'const a = "Sugerido con IA";',
      "<p>Listo (87% de confianza)</p>",
      'label: "Muy desactualizada",',
      '{r.status === "applied" ? "Aplicada" : "Deshecha"}',
      'category: "Frescura",',
      'origin: "MANUAL_FORM"',
      "WORKBOOK_IMPORT",
      "WORKBOOK_UNDO",
      "<button>Conectar fuente</button>",
    ]) {
      expect(infracciones(texto).length, texto).toBeGreaterThan(0);
    }
  });
  it("no atrapa el aviso al modelo externo, los comentarios ni nombres de constantes", () => {
    expect(infracciones("Tu archivo se envía a un modelo externo con IA para analizarlo.")).toEqual([]);
    expect(infracciones("// antes decía Sugerido con IA")).toEqual([]);
    expect(infracciones("/* Frescura */ const x = 1;")).toEqual([]);
    expect(infracciones("export const UNDO_WORKBOOK_IMPORT_URL = 'x';")).toEqual([]);
    expect(infracciones("Aplicada la regla")).not.toEqual([]);
    expect(infracciones("Acceso con IAM")).toEqual([]);
    expect(infracciones('<input accept="image/*" /> Sugerido con IA')).not.toEqual([]);
  });
});
