import { describe, expect, it } from "vitest";
import { CONTENT_FIELDS, CONTENT_REASONS } from "@/lib/memoria";
import { contentRejectedText, editedBy, memoriaText as t, pendingWriteText, revertNoReinstated, revertOmittedByPerson, toastDurationMs } from "@/lib/memoriaText";

const VOSEO = /\b(vos|sos|podés|tenés|cargá|escribí|archivá|creá|elegí|querés|sabés)\b/i;
const USTED = /\b(usted|puede cargar|su startup)\b/i;
const EMOJI = /\p{Extended_Pictographic}/u;

function newTexts(): string[] {
  const out: string[] = [];
  for (const reason of [...CONTENT_REASONS, null, "otro"]) for (const campo of [...CONTENT_FIELDS, null]) out.push(contentRejectedText(reason, campo));
  for (const a of ["crear", "reemplazar", "archivar"]) for (const p of ["interruptor", "nivel"]) out.push(pendingWriteText(a, p, "startup"), pendingWriteText(a, p, "fondo"));
  out.push(revertNoReinstated(1), revertNoReinstated(3), revertOmittedByPerson(1), revertOmittedByPerson(4), editedBy(null), editedBy("Ana"));
  for (const [k, v] of Object.entries(t)) {
    if (!/^(write_|archive_|entry_|revert_omitted|revert_no_re|proposal_topic)/.test(k)) continue;
    if (typeof v === "string") out.push(v);
    else if (typeof v === "function") {
      for (const args of [["Ana", "Claude"], ["Ana"], [null], [2, 80], ["startup"], ["fondo"], [3]]) {
        try {
          const r = (v as (...a: unknown[]) => unknown)(...args);
          if (typeof r === "string") out.push(r);
        } catch {
          /* firma distinta */
        }
      }
    } else if (v && typeof v === "object") out.push(...(Object.values(v) as string[]));
  }
  return out;
}

describe("textos de la escritura a mano", () => {
  it("trato de tú, sin voseo, sin usted, sin guiones largos, sin emojis y sin signos de exclamación", () => {
    const texts = newTexts();
    expect(texts.length).toBeGreaterThan(100);
    for (const s of texts) {
      expect(s).not.toMatch(VOSEO);
      expect(s).not.toMatch(USTED);
      expect(s).not.toMatch(/[—–]/);
      expect(s).not.toMatch(EMOJI);
      expect(s).not.toContain("!");
      expect(s).not.toContain("¡");
    }
  });

  it("A2: cada reason de la lista tiene su texto, con el campo al inicio y en mayúscula", () => {
    expect(contentRejectedText("imperative", "titulo")).toMatch(/^El título está escrito como una orden/);
    expect(contentRejectedText("system_marker", "texto")).toMatch(/^El texto tiene signos que no podemos guardar, como < o >/);
    expect(contentRejectedText("tool_reference", "texto")).toMatch(/^El texto usa una palabra que la memoria no acepta/);
    expect(contentRejectedText("instruction", "texto")).toContain("a partir de ahora");
    expect(contentRejectedText("url", "titulo")).toContain(".com");
    expect(contentRejectedText("email", "texto")).toContain("no guarda correos");
    expect(contentRejectedText("secret", "texto")).toContain("contraseña");
    expect(contentRejectedText("control_chars", "texto")).toContain("caracteres invisibles");
  });

  it("un reason o campo fuera de la lista da el texto genérico, y fragmento_fuente su mensaje propio", () => {
    expect(contentRejectedText("nuevo", "titulo")).toBe("El título no se puede guardar así. Revísalo y prueba de nuevo.");
    expect(contentRejectedText("imperative", null)).toMatch(/^Este campo está escrito como una orden/);
    expect(contentRejectedText("url", "fragmento_fuente")).toContain("archívala y crea una entrada nueva con el mismo título");
    // Motivo heredado rechazado: texto propio, sin "El motivo ..." ni control en el formulario.
    expect(contentRejectedText("tool_reference", "motivo")).toBe(
      "Esta entrada guarda un motivo que anotó la IA y que ya no cumple las reglas actuales, así que no se puede editar. Copia tu texto, archívala y crea una entrada nueva.",
    );
  });

  it("A3: interruptor sin segunda oración; nivel con una oración neutra siempre", () => {
    expect(pendingWriteText("crear", "interruptor", "startup")).toBe("Quedó para que la confirme el dueño de tu startup. La IA la empieza a usar cuando la confirme.");
    expect(pendingWriteText("reemplazar", "interruptor", "fondo")).toBe("Quedó para que lo confirme el dueño de tu fondo. Hasta entonces la IA usa la versión anterior.");
    expect(pendingWriteText("archivar", "interruptor", "startup")).toContain("Hasta entonces la IA la sigue leyendo.");
    for (const a of ["crear", "reemplazar", "archivar"]) expect(pendingWriteText(a, "nivel", "startup")).toMatch(/Este cambio en particular lo confirma solo el dueño, aunque tu equipo confirme lo demás\.$/);
    for (const s of [pendingWriteText("crear", "nivel", "startup"), pendingWriteText("archivar", "interruptor", "startup")]) {
      expect(s).not.toContain("Guardado");
      expect(s).not.toContain("Deshacer");
    }
  });

  it("textos corregidos por ux-critic: reasons nuevos, respaldo con campo null y rótulos", () => {
    expect(contentRejectedText("empty", "titulo")).toBe("El título está vacío. Escríbelo para guardar.");
    expect(contentRejectedText("too_long", "texto")).toBe("El texto es demasiado largo. Acórtalo.");
    expect(contentRejectedText("formula", "texto")).toBe("El texto empieza con un signo como =, + o @. Empieza con una palabra.");
    expect(contentRejectedText("invalid_field", "texto")).toBe(t.write_error_generic);
    expect(contentRejectedText("invalid_type", null)).toBe(t.write_error_generic);
    expect(contentRejectedText(null, null)).toBe("No pudimos guardar el cambio así. Revisa el título y el texto y prueba de nuevo.");
    expect(t.write_create_desc).toBe("La IA conectada de tu equipo tiene en cuenta lo que anotes aquí.");
    expect(t.entry_detail_desc).toBe("Esto es lo que lee la IA conectada de tu equipo.");
    expect(t.archive_undone).toBe("La entrada volvió a quedar en uso.");
    expect(t.write_type_help.contexto).toBe("Qué hace tu startup y cómo funciona el negocio.");
    expect(t.write_personal_data_line).toBe("No anotes datos personales ni claves.");
    expect(t.stale_person).toBe("La entrada cambió o se archivó después de esta propuesta. Descártala.");
    expect(t.memory_empty("fondo")).toBe("Todavía no hay nada en la memoria de tu fondo. Crea la primera entrada con una regla o un criterio que sigue tu equipo.");
    expect(t.entry_row_edited("Ana", "3 de enero de 2027")).toBe("Editada por Ana el 3 de enero de 2027");
    expect(t.entry_row_updated("3 de enero de 2027")).toBe("Actualizado 3 de enero de 2027");
  });

  it("A6 y A17.4: texto agregado, singular y plural, sin prometer recuperarlas", () => {
    expect(revertNoReinstated(1)).toContain("1 entrada que escribió una persona de tu equipo");
    expect(revertNoReinstated(1)).toContain("Desde aquí no podemos mostrarte cuál es.");
    expect(revertNoReinstated(2)).toContain("2 entradas que escribió una persona de tu equipo");
    expect(revertNoReinstated(2)).toContain("cuáles son.");
  });

  it("A12 cuota, A17.1 y A17.12", () => {
    expect(t.write_limit_draft).toBe("Hiciste muchos cambios en la última hora. Prueba de nuevo en un rato: tu borrador sigue aquí.");
    expect(t.write_limit_plain).toBe("Hiciste muchos cambios en la última hora. Prueba de nuevo en un rato.");
    expect(t.write_topic_exists_edit).toBe("Ya hay otra entrada con ese título. Cambia el título para guardar tus cambios.");
    expect(t.write_topic_exists_create).toBe("Ya hay una entrada con ese título.");
    expect(t.write_topic_exists_create_no_button).toBe("Ya hay una entrada con ese título. Usa otro título.");
    expect(t.archive_undo_topic_exists).toBe("No pudimos deshacer: alguien ya usó ese título en otra entrada. Esta quedó archivada.");
    expect(t.write_pending_limit).toBe("No pudimos dejar tu cambio en espera ahora. Prueba más tarde.");
  });

  it("A17.10: el aviso largo dura más que el corto", () => {
    expect(toastDurationMs("corto")).toBe(10_000);
    expect(toastDurationMs("x".repeat(400))).toBeGreaterThan(10_000);
  });
});
