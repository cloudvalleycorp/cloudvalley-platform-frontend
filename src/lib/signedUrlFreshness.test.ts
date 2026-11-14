import { describe, expect, it } from "vitest";
import { SIGNED_URL_QUERY_OPTIONS } from "@/lib/dataRoom";

const SERVER_TTL_MS = 5 * 60_000;

describe("URLs firmadas de lectura (vencen a los 5 minutos)", () => {
  it("las listas que las traen se renuevan antes del vencimiento", () => {
    expect(SIGNED_URL_QUERY_OPTIONS.refetchInterval).toBeLessThan(SERVER_TTL_MS);
  });
  it("no se conservan en caché hasta el vencimiento", () => {
    expect(SIGNED_URL_QUERY_OPTIONS.gcTime).toBeLessThan(SERVER_TTL_MS);
  });
  it("se vuelven a pedir al volver a la pestaña y al montar", () => {
    expect(SIGNED_URL_QUERY_OPTIONS.refetchOnWindowFocus).toBe("always");
    expect(SIGNED_URL_QUERY_OPTIONS.refetchOnMount).toBe("always");
  });
});
