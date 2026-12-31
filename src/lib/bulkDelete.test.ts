import { describe, expect, it } from "vitest";
import { runBulkRequests } from "@/lib/bulkDelete";

describe("runBulkRequests: lotes en serie (AUD-351)", () => {
  it("nunca tiene más de 4 peticiones en vuelo y cuenta aciertos y fallos", async () => {
    let inFlight = 0;
    let peak = 0;
    const ids = Array.from({ length: 11 }, (_, i) => `id${i}`);
    const { ok, failed } = await runBulkRequests(ids, async (id) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return new Response("{}", { status: id === "id3" ? 500 : 200 });
    });
    expect(peak).toBeLessThanOrEqual(4);
    expect(ok).toHaveLength(10);
    expect(failed).toEqual(["id3"]);
  });

  it("separa lo sin confirmar (5xx o sin respuesta) de lo que falló seguro (4xx)", async () => {
    const status: Record<string, number | "network"> = { a: 409, b: 503, c: "network", d: 200 };
    const { ok, failed, unconfirmed } = await runBulkRequests(["a", "b", "c", "d"], async (id) => {
      if (status[id] === "network") throw new TypeError("network");
      return new Response("{}", { status: status[id] as number });
    });
    expect(ok).toEqual(["d"]);
    expect(failed).toEqual(["a", "b", "c"]);
    expect(unconfirmed).toEqual(["b", "c"]);
  });
});
