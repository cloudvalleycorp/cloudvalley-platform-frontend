import { describe, expect, it } from "vitest";
import { latestSharedPeriod, periodLabel, reportOptionLabel } from "@/lib/sharedReportLabels";
import { filterDocumentsByQuery, recentDocuments, type DataRoomDocument } from "@/lib/dataRoom";

describe("latestSharedPeriod (INV-06)", () => {
  it("compara los meses como número: octubre gana a septiembre", () => {
    expect(latestSharedPeriod({ a: { "2026-9": 1, "2026-10": 2 } }, [])).toBe("2026-10");
  });
  it("un update publicado más nuevo que las series manda", () => {
    expect(latestSharedPeriod({ a: { "2026-9": 1 } }, [{ period: "2026-11" }, { period: null }])).toBe("2026-11");
  });
  it("sin dato devuelve null y no cuenta valores no numéricos", () => {
    expect(latestSharedPeriod({ a: { "2026-9": null } }, [])).toBeNull();
    expect(latestSharedPeriod(null, [])).toBeNull();
  });
});

describe("etiquetas de updates (INV-13)", () => {
  it("el selector muestra nombre y período", () => {
    expect(reportOptionLabel({ name: "Update", period: "2026-11" })).toBe("Update · Nov\u00A02026");
    expect(reportOptionLabel({ name: "Update", period: null })).toBe("Update");
    expect(periodLabel("2026-11")).toBe("Nov\u00A02026");
    expect(periodLabel("2026-11")).not.toContain(" ");
  });
});

const doc = (o: Partial<DataRoomDocument>) => ({ id: "x", name: "n", company_name: "Acme", created_at: "2026-12-01T00:00:00Z", ...o }) as DataRoomDocument;

describe("Data Room del fondo (INV-39)", () => {
  it("busca por documento o startup sin tildes ni mayúsculas", () => {
    const docs = [doc({ id: "1", name: "Balance Año" }), doc({ id: "2", name: "Otro", company_name: "Zeta" })];
    expect(filterDocumentsByQuery(docs, "ano").map((d) => d.id)).toEqual(["1"]);
    expect(filterDocumentsByQuery(docs, "ZETA").map((d) => d.id)).toEqual(["2"]);
    expect(filterDocumentsByQuery(docs, "  ")).toHaveLength(2);
  });
  it("recientes: por fecha descendente y con tope", () => {
    const docs = [doc({ id: "a", created_at: "2026-01-01T00:00:00Z" }), doc({ id: "b", created_at: "2026-03-01T00:00:00Z" }), doc({ id: "c", created_at: "bad" })];
    expect(recentDocuments(docs, 2).map((d) => d.id)).toEqual(["b", "a"]);
  });
});
