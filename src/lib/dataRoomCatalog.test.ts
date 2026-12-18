import { describe, expect, it } from "vitest";
import { CATALOG_CATEGORIES, CATALOG_DOCUMENTS, CRITICAL_TOTAL, coveredCatalogKeys, findCategoryFolderId } from "@/lib/dataRoomCatalog";

describe("catálogo de la guía del Data Room", () => {
  it("tiene los 26 documentos de la especificación del dueño: 11 críticos, 9 importantes y 6 recomendados", () => {
    expect(CATALOG_DOCUMENTS).toHaveLength(26);
    expect(CRITICAL_TOTAL).toBe(11);
    expect(CATALOG_DOCUMENTS.filter((d) => d.criticality === "important")).toHaveLength(9);
    expect(CATALOG_DOCUMENTS.filter((d) => d.criticality === "recommended")).toHaveLength(6);
  });

  it("cada clave es única, válida para el servidor y de una categoría existente", () => {
    const keys = CATALOG_DOCUMENTS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const d of CATALOG_DOCUMENTS) {
      expect(d.key).toMatch(/^[a-z0-9_]{1,64}$/);
      expect(CATALOG_CATEGORIES.some((c) => c.key === d.category)).toBe(true);
    }
  });

  it("los textos no llevan guiones largos ni voseo", () => {
    for (const d of CATALOG_DOCUMENTS) {
      for (const t of [d.name, d.contains, d.latam ?? ""]) {
        expect(t).not.toMatch(/[—–]/);
        expect(t).not.toMatch(/\b(vos|tenés|podés|cargá|subí)\b/i);
      }
    }
  });

  it("un documento cuenta como subido solo si tiene su clave y no está en falta", () => {
    const covered = coveredCatalogKeys([
      { catalog_key: "pitch_deck", status: "uploaded" },
      { catalog_key: "bylaws", status: "verified" },
      { catalog_key: "cap_table", status: "missing" },
      { catalog_key: null, status: "uploaded" },
    ]);
    expect([...covered].sort()).toEqual(["bylaws", "pitch_deck"]);
  });

  it("elige la carpeta migrada de la categoría, luego una de la raíz con su nombre, nunca una subcarpeta", () => {
    const pitch = CATALOG_CATEGORIES.find((c) => c.key === "pitch")!;
    expect(findCategoryFolderId(pitch, "c1", [{ id: "c1_pitch", name: "Otro nombre", parent_folder_id: null }])).toBe("c1_pitch");
    expect(findCategoryFolderId(pitch, "c1", [{ id: "f9", name: " pitch ", parent_folder_id: null }])).toBe("f9");
    expect(findCategoryFolderId(pitch, "c1", [{ id: "f8", name: "Pitch", parent_folder_id: "x" }])).toBeNull();
    expect(findCategoryFolderId(pitch, "c1", [])).toBeNull();
  });
});
