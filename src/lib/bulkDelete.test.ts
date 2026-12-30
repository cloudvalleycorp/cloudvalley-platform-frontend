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
});
