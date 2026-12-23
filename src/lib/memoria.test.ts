import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MemoriaApiError,
  classifyMemoriaError,
  confirmProposal,
  discardProposal,
  fetchConnections,
  fetchCountPending,
  fetchListEntries,
  fetchListPending,
  loginUrlFor,
  memoriaErrorKind,
  retryMemoriaRead,
  revertConnection,
  revokeConnection,
  setConfirmOption,
  setOwnersOnly,
  shouldReloadState,
} from "@/lib/memoria";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
afterEach(() => vi.unstubAllGlobals());

describe("classifyMemoriaError (sección 5)", () => {
  const table: Array<[number, string | null, string, string?]> = [
    [401, "not_authenticated", "login"],
    [401, "session_inactive", "login"],
    [401, null, "login"],
    [401, "reauth_required", "reauth_required"],
    [403, "confirm_not_allowed", "confirm_not_allowed"],
    [403, "high_level_required", "high_level_required"],
    [403, "not_allowed", "not_allowed"],
    [403, "role_not_allowed", "role_not_allowed"],
    [403, "terms_acceptance_required", "terms_acceptance_required"],
    [403, "plan_read_only", "plan_read_only"],
    [403, "request_not_allowed", "programming"],
    [403, "web_confirmation_required", "programming"],
    [400, "invalid_request", "programming"],
    [405, "method_not_allowed", "programming"],
    [404, "not_found", "not_found"],
    [404, "connection_not_available", "connection_not_available"],
    [404, null, "route_missing"],
    [404, null, "temporarily_unavailable", "revoke"],
    [409, "hash_mismatch", "hash_mismatch"],
    [409, "not_pending", "not_pending"],
    [409, "stale", "stale"],
    [409, "topic_conflict", "topic_conflict"],
    [409, "proposer_left", "proposer_left"],
    [409, "proposal_tampered", "proposal_tampered"],
    [409, "entries_limit", "entries_limit"],
    [409, "chars_limit", "chars_limit"],
    [409, "codigo_nuevo", "temporarily_unavailable"],
    [410, "proposal_expired", "proposal_expired"],
    [429, "read_limit", "read_limit"],
    [429, "read_limit", "revert_rate_limit", "revert"],
    [429, "rate_limited", "rate_limited", "owners-only"],
    [503, "brain_disabled", "brain_disabled"],
    [503, "config_invalid", "brain_disabled"],
    [503, "check_failed", "temporarily_unavailable"],
    [503, "temporarily_unavailable", "temporarily_unavailable"],
    [500, null, "temporarily_unavailable"],
    [403, "algo_desconocido", "temporarily_unavailable"],
  ];
  it.each(table)("%i %s -> %s", (status, code, kind, endpoint) => {
    expect(classifyMemoriaError(status, code, (endpoint as never) ?? "brain")).toBe(kind);
  });

  it("todo 403 de permisos recarga el estado; un 409 no", () => {
    expect(shouldReloadState("confirm_not_allowed")).toBe(true);
    expect(shouldReloadState("not_allowed")).toBe(true);
    expect(shouldReloadState("hash_mismatch")).toBe(false);
  });

  it("solo se reintenta un fallo transitorio, una vez", () => {
    expect(retryMemoriaRead(0, new MemoriaApiError(503, "check_failed", "temporarily_unavailable"))).toBe(true);
    expect(retryMemoriaRead(1, new MemoriaApiError(503, "check_failed", "temporarily_unavailable"))).toBe(false);
    expect(retryMemoriaRead(0, new MemoriaApiError(403, "not_allowed", "not_allowed"))).toBe(false);
    expect(memoriaErrorKind(new TypeError("Failed to fetch"))).toBe("temporarily_unavailable");
  });

  it("el login conserva el destino como ruta interna codificada", () => {
    expect(loginUrlFor("/settings/memoria")).toBe("/login?next=%2Fsettings%2Fmemoria");
    // Otros llamadores (401 sin sesión) no llevan reauth.
    expect(loginUrlFor("/settings/memoria")).not.toContain("reauth");
    // Reingreso con sesión vieja: reauth=1 y next sin consulta (el servidor descarta ?, = y &).
    expect(loginUrlFor("/settings/memoria?revert=conn_1", { reauth: true })).toBe("/login?reauth=1&next=%2Fsettings%2Fmemoria");
  });
});

describe("llamadas: forma exacta de cada request", () => {
  const stub = (body: unknown = {}, status = 200) => {
    const f = vi.fn(async () => json(body, status));
    vi.stubGlobal("fetch", f);
    return f;
  };
  const call = (f: ReturnType<typeof vi.fn>) => {
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    return { url, init };
  };

  it("los cuatro GET van con cookie, sin query y sin cuerpo", async () => {
    for (const [fn, path] of [
      [fetchCountPending, "/brain-count-pending"],
      [fetchListPending, "/brain-list-pending"],
      [fetchListEntries, "/brain-list-entries"],
      [fetchConnections, "/mcp-connections-list"],
    ] as const) {
      const f = stub();
      await fn();
      const { url, init } = call(f);
      expect(url.endsWith(path)).toBe(true);
      expect(url).not.toContain("?");
      expect(init.credentials).toBe("include");
      expect(init.method ?? "GET").toBe("GET");
      expect(init.body).toBeUndefined();
    }
  });

  it("los POST llevan JSON con las llaves exactas del contrato", async () => {
    const cases: Array<[() => Promise<unknown>, string, unknown]> = [
      [() => confirmProposal("pr_x", "h1"), "/brain-confirm", { proposal_id: "pr_x", hash: "h1" }],
      [() => discardProposal("pr_x"), "/brain-discard", { proposal_id: "pr_x" }],
      [() => setConfirmOption(true), "/brain-set-confirm-option", { valor: true }],
      [() => revertConnection("s1"), "/brain-revert-connection", { sesion_ia: "s1" }],
      [() => revokeConnection("c1"), "/mcp-connection-revoke", { connection_id: "c1" }],
      [() => setOwnersOnly(false), "/mcp-set-owners-only", { valor: false }],
    ];
    for (const [run, path, body] of cases) {
      const f = stub();
      await run();
      const { url, init } = call(f);
      expect(url.endsWith(path)).toBe(true);
      expect(init.method).toBe("POST");
      expect(init.credentials).toBe("include");
      expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
      expect(JSON.parse(init.body as string)).toEqual(body);
    }
  });

  it("conserva archivadas, archivadas_truncado, truncado y sesion_ia tal como llegan", async () => {
    stub({ entradas: [{ entry_id: "e1", estado: "en_uso", sesion_ia: "s1" }], truncado: true, archivadas: 3, archivadas_truncado: true, brain_version: 4, pendientes: 0 });
    const r = await fetchListEntries();
    expect(r.archivadas).toBe(3);
    expect(r.archivadas_truncado).toBe(true);
    expect(r.truncado).toBe(true);
    expect(r.entradas[0].sesion_ia).toBe("s1");
  });

  it("no inventa campos: un backend sin R-8 deja archivadas indefinido", async () => {
    stub({ entradas: [], truncado: false, brain_version: 1, pendientes: 0 });
    expect((await fetchListEntries()).archivadas).toBeUndefined();
  });

  it("un error del servidor lanza MemoriaApiError con su kind y nunca devuelve datos", async () => {
    stub({ error: "texto", code: "brain_disabled" }, 503);
    await expect(fetchCountPending()).rejects.toMatchObject({ status: 503, code: "brain_disabled", kind: "brain_disabled" });
  });

  it("un 200 sin JSON no cuenta como confirmación", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 200 })));
    await expect(confirmProposal("pr_x", "h")).rejects.toMatchObject({ kind: "temporarily_unavailable" });
  });

  it("una red caída se propaga como fallo, sin datos de reemplazo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(fetchConnections()).rejects.toBeInstanceOf(TypeError);
  });

  it("revocar con 404 sin code es un fallo de desconexión, no una ruta en pausa", async () => {
    stub({}, 404);
    await expect(revokeConnection("c1")).rejects.toMatchObject({ kind: "temporarily_unavailable" });
  });
});
