import { describe, expect, it } from "vitest";
import { MemoryApiError } from "@/lib/memory";
import { connectionName, revertToastText, undoFailureText, writeFailure } from "./memoryLogic";
import { memoryText as t } from "@/lib/memoryText";

const err = (status: number, code: string, kind: ConstructorParameters<typeof MemoryApiError>[2], detail?: { reason?: string; field?: string }) => new MemoryApiError(status, code, kind, detail);
const ctx = { action: "create" as const, entity: "startup" as const };

describe("writeFailure: qué hace la pantalla ante cada error", () => {
  it("contenido rechazado: bajo el campo si tiene control, mensaje del formulario si no", () => {
    expect(writeFailure(err(400, "invalid_content", "invalid_content", { reason: "email", field: "text" }), ctx)).toEqual({ type: "field", field: "text", text: "El texto tiene un correo. Quítalo: la memoria no guarda correos." });
    expect(writeFailure(err(400, "invalid_content", "invalid_content", { reason: "url", field: "source_fragment" }), ctx).type).toBe("form");
    expect(writeFailure(err(400, "invalid_content", "invalid_content"), ctx)).toMatchObject({ type: "form", text: "No pudimos guardar el cambio así. Revisa el título y el texto y prueba de nuevo." });
  });
  it("login, reauth y título repetido", () => {
    expect(writeFailure(err(401, "not_authenticated", "login"), ctx)).toEqual({ type: "login" });
    expect(writeFailure(err(401, "reauth_required", "reauth_required"), ctx)).toEqual({ type: "reauth" });
    expect(writeFailure(err(409, "topic_exists", "topic_exists"), ctx)).toEqual({ type: "topic_exists" });
  });
  it("not_in_use y stale en edición: un solo texto; al archivar, recargar la lista", () => {
    for (const code of ["not_in_use", "stale"] as const) {
      expect(writeFailure(err(409, code, code), { action: "replace", entity: "startup" })).toEqual({ type: "reload", text: t.write_gone_while_editing });
      expect(writeFailure(err(409, code, code), { action: "archive", entity: "startup" })).toEqual({ type: "reload", text: t.archive_gone });
    }
  });
  it("cuota: con borrador conserva el borrador; al archivar no lo promete", () => {
    expect(writeFailure(err(429, "write_limit", "write_limit"), ctx)).toEqual({ type: "form", text: t.write_limit_draft });
    expect(writeFailure(err(429, "write_limit", "write_limit"), { action: "archive", entity: "startup" })).toEqual({ type: "form", text: t.write_limit_plain });
  });
  it("403 not_allowed, 503 y un fallo de red tienen texto propio y no el del servidor", () => {
    expect(writeFailure(err(403, "not_allowed", "not_allowed"), ctx)).toEqual({ type: "form", text: "No tienes permiso para cambiar la memoria de tu startup." });
    expect(writeFailure(err(503, "check_failed", "temporarily_unavailable"), ctx)).toEqual({ type: "form", text: t.write_error_generic });
    expect(writeFailure(new TypeError("Failed to fetch"), ctx)).toEqual({ type: "form", text: t.write_error_generic });
  });
});

describe("undoFailureText", () => {
  it("ventana cerrada, memoria llena, contenido y título ocupado", () => {
    expect(undoFailureText(err(409, "restore_window_closed", "restore_window_closed"))).toBe("Ya pasó el tiempo para deshacer. La entrada quedó archivada.");
    expect(undoFailureText(err(409, "entries_limit", "entries_limit"))).toBe("No pudimos deshacer: tu memoria llegó al máximo de entradas.");
    expect(undoFailureText(err(400, "invalid_content", "invalid_content"))).toBe("No pudimos deshacer: el texto ya no cumple las reglas actuales.");
    expect(undoFailureText(err(409, "topic_exists", "topic_exists"))).toBe(t.archive_undo_topic_exists);
    expect(undoFailureText(err(429, "write_limit", "write_limit"))).toBe(t.write_limit_plain);
  });
});

describe("revertToastText con los contadores nuevos", () => {
  const base = { reverted: 3, discarded: 0, skipped: 0, skipped_no_permission: 0, truncated: false, brain_version: 1, pending: 0 };
  it("sin contadores nuevos (backend viejo) queda igual", () => {
    expect(revertToastText(base, "startup", false)).toBe("Se archivaron 3 entradas de esta conexión.");
  });
  it("omitidas por persona y no reinstaladas: texto agregado, sin lista por fila", () => {
    const msg = revertToastText({ ...base, skipped_by_person: 2, not_reinstated: 1 }, "startup", false);
    expect(msg).toContain("Se archivaron 3 entradas de esta conexión.");
    expect(msg).toContain("1 entrada que escribió una persona de tu equipo");
    expect(msg).toContain("2 entradas que editó una persona de tu equipo se quedaron en uso");
  });
  it("si solo hubo entradas editadas por una persona, no dice que no había nada", () => {
    const msg = revertToastText({ ...base, reverted: 0, skipped_by_person: 1 }, "startup", false);
    expect(msg).not.toBe(t.revert_nothing);
    expect(msg).toContain("1 entrada que editó una persona");
  });
});

describe("nombreConexion", () => {
  const e = (over: Record<string, unknown>) => ({ entry_id: "x", state: "in_use", author_name: "Beto", ...over }) as never;
  it("sale solo de conexion.person_name, aunque venga en otra entrada de la misma IA", () => {
    const list = [e({ ai_session: "c1" }), e({ ai_session: "c1", connection: { client: "Claude", date: null, person_name: "Ana" } })];
    expect(connectionName(list, "c1")).toBe("Ana");
  });
  it("sin persona no cae a author_name: null (los textos dicen 'esta conexión')", () => {
    expect(connectionName([e({ ai_session: "c1", connection: { client: "Claude", date: null } })], "c1")).toBeNull();
    expect(connectionName([e({ ai_session: "c1" })], "c1")).toBeNull();
    expect(connectionName([e({ ai_session: "c1" })], undefined)).toBeNull();
  });
});

describe("revertToastText: nunca vacío salvo para el llamador que lo omite", () => {
  it("solo omitidas por persona con withOmitted=false devuelve cadena vacía (el llamador no muestra toast)", () => {
    const r = { reverted: 0, discarded: 0, skipped: 0, skipped_no_permission: 0, skipped_by_person: 2, truncated: false } as never;
    expect(revertToastText(r, "startup", false, false)).toBe("");
  });
});
