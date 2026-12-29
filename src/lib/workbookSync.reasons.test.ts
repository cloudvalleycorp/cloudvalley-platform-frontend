import { describe, expect, it } from "vitest";
import { normalizePreservedReason, preservedReasonLabel } from "./workbookSync";

describe("motivos de valores preservados", () => {
  it("convierte los códigos viejos y deja pasar los nuevos", () => {
    expect(normalizePreservedReason("carga_manual")).toBe("manual_entry");
    expect(normalizePreservedReason("editado_a_mano")).toBe("edited_by_hand");
    expect(normalizePreservedReason("otra_fuente")).toBe("other_source");
    expect(normalizePreservedReason("borrado_a_mano")).toBe("deleted_by_hand");
    expect(normalizePreservedReason("otra_moneda")).toBe("other_currency");
    expect(normalizePreservedReason("mes_parcial")).toBe("partial_month");
    expect(normalizePreservedReason("edited_by_hand")).toBe("edited_by_hand");
  });
  it("el texto sale igual con el código viejo o el nuevo; uno desconocido no tiene texto", () => {
    expect(preservedReasonLabel("editado_a_mano")).toBe(preservedReasonLabel("edited_by_hand"));
    expect(preservedReasonLabel("edited_by_hand")).toBe("lo corregiste a mano");
    expect(preservedReasonLabel("zzz")).toBeUndefined();
  });
});
