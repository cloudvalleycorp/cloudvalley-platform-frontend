import { afterEach, describe, expect, it, vi } from "vitest";
import { saveFundProfile } from "@/lib/fundProfile";

const spyFetch = () => vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
afterEach(() => vi.restoreAllMocks());

describe("saveFundProfile", () => {
  it("manda el nombre actual junto a fund_id, que el servidor exige al dueño", async () => {
    const fetch = spyFetch();
    const result = await saveFundProfile("f1", "Fondo Norte", { vertical: " Fintech ", description: "" }, null);
    expect(result.ok).toBe(true);
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ fund_id: "f1", name: "Fondo Norte", vertical: "Fintech" });
  });

  it("sin campos con valor no llama al servidor, ni siquiera sin nombre", async () => {
    const fetch = spyFetch();
    expect(await saveFundProfile("f1", "", { vertical: "  " }, null)).toEqual({ ok: true, status: null, message: "" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("con nombre vacío no llama al servidor y devuelve un error", async () => {
    const fetch = spyFetch();
    const result = await saveFundProfile("f1", "   ", { vertical: "Fintech" }, null);
    expect(result).toMatchObject({ ok: false, status: null });
    expect(result.message).toContain("No pudimos leer el nombre de tu fondo");
    expect(fetch).not.toHaveBeenCalled();
  });
});
