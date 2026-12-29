import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryApiError, buildWriteBody, classifyMemoryError, localDateIso, memoryErrorKind, writeEntry } from "@/lib/memory";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
afterEach(() => vi.unstubAllGlobals());

const KEYS = ["action", "entry_id", "local_date", "reason", "restore_version", "text", "title", "type"];

describe("cuerpo de brain-write-entry", () => {
  it("siempre lleva las 8 llaves exactas, con null en las que no aplican", () => {
    const body = buildWriteBody({ action: "archive", entry_id: "en_abc12345" });
    expect(Object.keys(body).sort()).toEqual(KEYS);
    expect(body).toEqual({ action: "archive", entry_id: "en_abc12345", type: null, title: null, text: null, reason: null, local_date: null, restore_version: null });
  });

  it("local_date va solo al crear una decisión, con la fecha local del navegador (no la UTC)", () => {
    const now = new Date(2026, 11, 22, 23, 30); // 22/12/2026 23:30 hora local
    expect(localDateIso(now)).toBe("2026-12-22");
    expect(buildWriteBody({ action: "create", type: "decision", title: "t", text: "x", reason: "m" }, now).local_date).toBe("2026-12-22");
    expect(buildWriteBody({ action: "create", type: "criterion", title: "t", text: "x" }, now).local_date).toBeNull();
    expect(buildWriteBody({ action: "replace", entry_id: "en_abc12345", type: "decision", title: "t", text: "x", reason: "m" }, now).local_date).toBeNull();
    expect(buildWriteBody({ action: "restore", entry_id: "en_abc12345", restore_version: 3 }, now).local_date).toBeNull();
  });
});

describe("writeEntry: 200 y 202", () => {
  it("200 aplicada: POST con cookie, JSON y llaves exactas; devuelve restore_version al archivar", async () => {
    const f = vi.fn(async () => json({ state: "applied", action: "archive", entry_id: "en_abc12345", proposal_id: null, restore_version: 4, brain_version: 9, pending: 0 }));
    vi.stubGlobal("fetch", f);
    const r = await writeEntry(buildWriteBody({ action: "archive", entry_id: "en_abc12345" }));
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.endsWith("/brain-write-entry")).toBe(true);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(Object.keys(JSON.parse(String(init.body))).sort()).toEqual(KEYS);
    expect(r).toMatchObject({ state: "applied", restore_version: 4, proposal_id: null });
  });

  it("202 pendiente: se distingue por `estado` y trae proposal_id y pending_by", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ state: "pending", action: "create", entry_id: null, proposal_id: "pr_1", expires_at: "2026-12-30T10:00:00Z", pending_by: "level", brain_version: 2, pending: 1 }, 202)));
    const r = await writeEntry(buildWriteBody({ action: "create", type: "criterion", title: "t", text: "x" }));
    expect(r).toMatchObject({ state: "pending", proposal_id: "pr_1", pending_by: "level" });
  });
});

describe("writeEntry: errores por code, nunca por el texto del servidor", () => {
  const table: Array<[number, string, string]> = [
    [400, "invalid_content", "invalid_content"],
    [400, "invalid_request", "programming"],
    [401, "reauth_required", "reauth_required"],
    [401, "not_authenticated", "login"],
    [403, "not_allowed", "not_allowed"],
    [403, "web_confirmation_required", "programming"],
    [404, "not_found", "not_found"],
    [409, "topic_exists", "topic_exists"],
    [409, "not_in_use", "not_in_use"],
    [409, "no_changes", "no_changes"],
    [409, "stale", "stale"],
    [409, "entries_limit", "entries_limit"],
    [409, "chars_limit", "chars_limit"],
    [409, "restore_window_closed", "restore_window_closed"],
    [429, "write_limit", "write_limit"],
    [429, "pending_limit", "pending_limit"],
    [503, "brain_disabled", "brain_disabled"],
    [503, "check_failed", "temporarily_unavailable"],
  ];
  it.each(table)("%i %s -> %s", async (status, code, kind) => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "TEXTO DEL SERVIDOR", code }, status)));
    const err = await writeEntry(buildWriteBody({ action: "archive", entry_id: "en_abc12345" })).catch((e) => e);
    expect(err).toBeInstanceOf(MemoryApiError);
    expect(err.kind).toBe(kind);
    expect(err.message).not.toContain("TEXTO DEL SERVIDOR");
  });

  it("write_limit llega también en Deshacer por conexión y se reconoce", () => {
    expect(classifyMemoryError(429, "write_limit", "revert")).toBe("write_limit");
    expect(classifyMemoryError(429, "read_limit", "revert")).toBe("revert_rate_limit");
  });

  it("invalid_content guarda reason y campo solo si están en la lista blanca", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "x", code: "invalid_content", reason: "imperative", field: "title" }, 400)));
    const ok = await writeEntry(buildWriteBody({ action: "create", type: "criterion", title: "t", text: "x" })).catch((e) => e);
    expect([ok.reason, ok.field]).toEqual(["imperative", "title"]);
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "x", code: "invalid_content", reason: "<script>", field: "otro" }, 400)));
    const bad = await writeEntry(buildWriteBody({ action: "create", type: "criterion", title: "t", text: "x" })).catch((e) => e);
    expect([bad.kind, bad.reason, bad.field]).toEqual(["invalid_content", null, null]);
  });

  it("un fallo de red no es un error del servidor: se trata como no disponible", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    const err = await writeEntry(buildWriteBody({ action: "archive", entry_id: "en_abc12345" })).catch((e) => e);
    expect(memoryErrorKind(err)).toBe("temporarily_unavailable");
  });
});
