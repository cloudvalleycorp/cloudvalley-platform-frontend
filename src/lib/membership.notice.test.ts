import { describe, it, expect } from "vitest";
import { memberPermissionsNotice } from "./membership";

describe("memberPermissionsNotice", () => {
  it("apagados: lo demás queda en manos del dueño", () => {
    expect(memberPermissionsNotice({ edit_values: false, publish: false })).toContain("queda en tus manos");
  });
  it("nombra solo lo encendido", () => {
    expect(memberPermissionsNotice({ edit_values: false, publish: true })).toMatch(/También va a poder publicar y enviar reportes al fondo\./);
    expect(memberPermissionsNotice({ edit_values: true, publish: true })).toMatch(/corregir valores cargados y publicar y enviar reportes al fondo/);
  });
});
