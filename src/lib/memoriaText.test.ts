import { describe, expect, it } from "vitest";
import {
  archivedCount,
  entidadDe,
  memoriaText as t,
  nombreDe,
  pideAcortar,
  pideArchivar,
  pideCambiar,
  pideProponer,
  pideProponerMin,
  revertConfirmAction,
  revertConfirmBody,
  revertDone,
  revertPartial,
} from "@/lib/memoriaText";

const con = { tieneConexion: true, entidad: "startup" as const };
const sin = { tieneConexion: false, entidad: "fondo" as const };

/** Evalúa cada entrada del catálogo con variables de prueba y devuelve todos los textos resultantes. */
function allTexts(): string[] {
  const out: string[] = [];
  const nombre = "Ana";
  for (const value of Object.values(t) as unknown[]) {
    if (typeof value === "string") out.push(value);
    else if (value && typeof value === "object") out.push(...(Object.values(value) as string[]));
    else if (typeof value === "function") {
      const fn = value as (...a: unknown[]) => unknown;
      const tries: unknown[][] = [
        ["Acme"], ["Acme", "Cliente"], [3], [3, false], [3, true], [1, false], [con], [sin], ["startup"], ["fondo"], [nombre],
        ["01/02/2026", nombre, "Cliente"], ["01/02/2026", "Cliente"], ["01/02/2026", null], [nombre, "Cliente"], [null, "Cliente"],
        [2, false, con], [2, true, sin], [1, false, con], [2, 1, 1, "startup"], [2, 0], [3, true], [null],
      ];
      for (const args of tries) {
        try {
          const r = fn(...args);
          if (typeof r === "string") out.push(r);
        } catch {
          /* firma distinta */
        }
      }
    }
  }
  return out;
}

describe("catálogo de memoria: variables y plurales", () => {
  it("memory_intro y memory_connections_line llevan sus variables", () => {
    expect(t.memory_intro("Acme")).toContain("de Acme:");
    expect(t.memory_connections_line(2)).toBe("Tus IA conectadas: 2.");
    expect(t.memory_connections_line(0)).toBe("No tienes IA conectadas.");
  });

  it("proposal_origin usa nombre, cliente entre comillas angulares y 'una persona que ya no está' si el nombre es null", () => {
    expect(t.proposal_origin("1 ene", "Ana", "Acme IA")).toBe(
      "Propuesta el 1 ene desde la IA de Ana, que se identifica como «Acme IA». Puede venir de algo que la IA leyó: revísala antes de confirmar."
    );
    expect(t.proposal_origin("1 ene", null, "X")).toContain("la IA de una persona que ya no está,");
    expect(t.proposal_origin_own("1 ene", "X")).toContain("desde tu IA");
    expect(t.proposal_origin_no_connection("1 ene", null)).toContain("por una persona que ya no está.");
    expect(nombreDe("   ")).toBe("una persona que ya no está");
  });

  it("rótulos de motivo y fragmento van aparte del valor y sin comillas", () => {
    expect(t.proposal_reason_label).toBe("Motivo que anotó la IA, sin verificar");
    expect("reason_by_person_label" in t).toBe(false);
    expect(t.proposal_fragment_label).toBe("Lo que leyó la IA");
    expect(t.third_party_label).toBe("Texto propuesto por la IA");
  });

  it("las frases marcan cada texto de tercero (nombre y cliente) y sin marca quedan como texto plano", () => {
    const m = (x: string) => `[${x}]`;
    expect(t.proposal_origin("1 ene", "Ana", "IA", m)).toContain("la IA de [Ana], que se identifica como «[IA]».");
    expect(t.proposal_origin_no_connection("1 ene", null, m)).toContain("por [una persona que ya no está].");
    expect(t.entry_confirmed_by("Beto", m)).toBe("Confirmada por [Beto].");
    expect(t.revert_other_hint).toBe("Si esta IA sigue conectada, puede volver a proponer. Quien la conectó puede desconectarla desde Conexiones de IA.");
    expect(t.revert_all_edited_title("Ana", m)).toBe("Lo que anotó la IA de [Ana]");
    expect(t.revert_all_edited_title(null, m)).toBe("Lo que anotó esta IA");
    expect(t.revert_confirm_title("Ana", m)).toBe("Deshacer lo que anotó la IA de [Ana]");
    expect(t.revert_confirm_title(null, m)).toBe("Deshacer lo que anotó esta IA");
    expect(t.revert_button).toBe("Deshacer todo lo que anotó esta IA");
  });

  it("rótulos de acción y tipo: conocidos y desconocidos", () => {
    expect(t.action_labels.crear).toBe("Nueva entrada");
    expect(t.type_labels.regla_de_metrica).toBe("Regla de métrica");
    expect(t.action_unknown).toBe("Propuesta");
    expect(t.type_unknown).toBe("Otro");
    expect(t.date_unknown).toBe("fecha desconocida");
  });

  it("archived_count: plural, singular y 'al menos' con truncado", () => {
    expect(archivedCount(5)).toBe("5 entradas archivadas, que no se muestran aquí.");
    expect(archivedCount(1)).toBe("1 entrada archivada, que no se muestra aquí.");
    expect(archivedCount(1000, true)).toBe("Al menos 1000 entradas archivadas, que no se muestran aquí.");
  });

  it("vencimiento: hoy, mañana y en n días", () => {
    expect(t.proposal_expires_days(0)).toBe("Vence hoy.");
    expect(t.proposal_expires_days(1)).toBe("Vence mañana.");
    expect(t.proposal_expires_days(5)).toBe("Vence en 5 días.");
  });

  it("los textos de volver a proponer se eligen por datos y la variante mínima empieza en minúscula", () => {
    expect(pideProponer(con)).toBe("Pídele a tu IA que la proponga de nuevo.");
    expect(pideProponer(sin)).toBe("Pídele a alguien de tu fondo que tenga una IA conectada que la proponga de nuevo.");
    expect(pideCambiar(con)).toBe("Pídele a tu IA que cambie la que ya está.");
    expect(pideArchivar(sin)).toContain("archive alguna entrada que ya no uses");
    expect(pideAcortar(con)).toBe("Pídele a tu IA que la acorte o que archive alguna entrada");
    expect(pideProponerMin(con)).toBe("pídele a tu IA que la proponga de nuevo.");
    expect(t.entries_limit(sin)).toBe(
      "La memoria de tu fondo llegó al máximo de entradas. Pídele a alguien de tu fondo que tenga una IA conectada que archive alguna entrada que ya no uses y vuelve a confirmar."
    );
    expect(t.proposal_expired(con)).toBe("Esta propuesta venció sin confirmarse. Pídele a tu IA que la proponga de nuevo.");
  });

  it("deshacer: cuerpo y acción según n, truncado y casilla", () => {
    // Sección 3 del diseño: no se promete reinstalar lo reemplazado (hoy solo vuelve lo escrito por una persona).
    expect(revertConfirmBody(3, false, con)).toMatch(/^Se archivará lo que anotó esta IA y se descartarán sus propuestas pendientes\./);
    expect(revertConfirmBody(3, false, con)).toContain("Lo que una persona de tu equipo editó después no se toca");
    expect(revertConfirmBody(3, false, con)).not.toContain("había reemplazado");
    expect(revertConfirmBody(400, true, sin)).toBe(revertConfirmBody(3, false, con));
    expect(revertConfirmAction(1, false)).toBe("Deshacer 1 entrada");
    expect(revertConfirmAction(4, false, true)).toBe("Deshacer 4 entradas y desconectar");
    expect(revertConfirmAction(1, false, true)).toBe("Deshacer 1 entrada y desconectar");
    expect(revertConfirmAction(100, true)).toBe("Deshacer al menos 100 entradas");
  });

  it("resultado de deshacer: con y sin descartadas, parcial con y sin permiso", () => {
    expect(revertDone(3, 0)).toBe("Se archivaron 3 entradas de esta IA.");
    expect(revertDone(3, 2)).toBe("Se archivaron 3 entradas y se descartaron 2 propuestas de esta IA.");
    expect(revertDone(1, 0)).toBe("Se archivó 1 entrada de esta IA.");
    expect(revertDone(1, 1)).toBe("Se archivó 1 entrada y se descartó 1 propuesta de esta IA.");
    expect(revertPartial(1, 1, 0, "startup")).toBe("Se archivó 1 entrada de esta IA. 1 no se tocó porque ya había cambiado.");
    expect(revertPartial(3, 2, 0, "startup")).toBe("Se archivaron 3 entradas de esta IA. 2 no se tocaron porque ya habían cambiado.");
    // omitidas_sin_permiso está contenida en omitidas: no se suma ni se repite.
    expect(revertPartial(3, 2, 1, "startup")).toBe("Se archivaron 3 entradas de esta IA. 1 no se tocó porque ya había cambiado. 1 solo la puede deshacer el dueño de tu startup.");
    expect(revertPartial(3, 3, 3, "fondo")).toBe("Se archivaron 3 entradas de esta IA. 3 solo las puede deshacer el dueño de tu fondo.");
    expect(revertPartial(0, 2, 0, "startup")).toBe("2 no se tocaron porque ya habían cambiado.");
    expect(revertPartial(0, 1, 1, "startup", 2)).toBe("Se descartaron 2 propuestas de esta IA. 1 solo la puede deshacer el dueño de tu startup.");
    expect(revertPartial(0, 2, 0, "startup")).not.toContain("Se archivaron 0");
  });

  it("entidad según el rol", () => {
    expect(entidadDe("investor")).toBe("fondo");
    expect(entidadDe("user")).toBe("startup");
    expect(t.memory_empty("fondo")).toContain("la memoria de tu fondo.");
    expect(t.confirm_not_allowed_state("startup")).toBe("Solo el dueño de tu startup confirma la memoria.");
  });

  it("conexiones: cliente vacío, último uso nulo y organización en los textos", () => {
    expect(t.ai_connection_client("")).toBe("Una IA sin nombre");
    expect(t.ai_connection_client("Asistente X")).toBe("Una IA que se identifica como «Asistente X»");
    expect(t.ai_connection_last_use(null)).toBe("Todavía no la usaste");
    expect(t.ai_disconnect_body("Acme")).toContain("métricas y la memoria de Acme");
    expect(t.ai_connect_address_label("https://mcp.example/x")).toBe("Dirección para tu IA: https://mcp.example/x");
  });
});

describe("catálogo de memoria: tono (D104)", () => {
  const texts = allTexts();
  it("el barrido evalúa una cantidad razonable de textos", () => {
    expect(texts.length).toBeGreaterThan(150);
  });
  it("sin guiones largos, emojis ni signos de exclamación", () => {
    for (const s of texts) {
      expect(s, s).not.toMatch(/[—–]/);
      expect(s, s).not.toMatch(/[!¡]/);
      expect(s, s).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
  it("sin voseo", () => {
    const voseo = /\b(vos|sos|podés|tenés|querés|sabés|cargá|conectá|revisá|probá|pedí|hacé|elegí|escribinos|confirmá|descartá|recargá|desconectá|volvé|ingresá|mirá|usá)\b/i;
    for (const s of texts) expect(s, s).not.toMatch(voseo);
  });
  it("sin 'usted' ni formas formales", () => {
    const usted = /\b(usted|ustedes|su startup|su fondo|puede cargar|por favor)\b/i;
    for (const s of texts) expect(s, s).not.toMatch(usted);
  });
  it("sin jerga técnica ni frases prohibidas", () => {
    for (const s of texts) {
      expect(s, s).not.toMatch(/\b(endpoint|payload|token|timeout|Firestore|Supabase)\b/i);
      expect(s, s).not.toMatch(/exitosamente|ocurrió un error|algo salió mal|lo sentimos/i);
    }
  });
  it("sin llaves de variable sin resolver", () => {
    for (const s of texts) expect(s, s).not.toMatch(/\{[a-z_ñ]+\}/i);
  });
});

describe("claves de la ronda de correcciones de Conexiones de IA", () => {
  it("textos nuevos y variante de IA sin nombre", () => {
    expect(t.ai_connect_title).toBe("Conectar una IA");
    expect(t.ai_connections_list_label).toBe("Tus conexiones");
    expect(t.ai_owners_only_confirm_action).toBe("Permitir solo a los dueños");
    expect(t.ai_who_can_connect_saving).toBe("Guardando…");
    expect(t.ai_disconnecting).toBe("Desconectando…");
    expect(t.ai_disconnect_title("")).toBe("Desconectar una IA sin nombre");
    expect(t.ai_disconnect_title("X")).toBe("Desconectar la IA que se identifica como «X»");
  });
});

describe("terminología: ningún texto del bloque Conexiones de IA ni de su línea en Memoria dice organización", () => {
  it("ai_* y memory_connections_*, con startup y con fondo", () => {
    for (const entidad of ["startup", "fondo"] as const) {
      for (const [key, value] of Object.entries(t)) {
        if (!key.startsWith("ai_") && !key.startsWith("memory_connections")) continue;
        const out = typeof value === "function" ? (value as (...a: unknown[]) => unknown)(key === "ai_connection_last_use" ? null : key.includes("entidad") ? entidad : entidadArg(key, entidad), entidad) : value;
        expect(String(out), key).not.toMatch(/organizaci/i);
      }
    }
  });
  it("línea de Memoria en pausa y textos con entidad", () => {
    expect(t.memory_connections_line_paused(2)).toBe("Tus IA conectadas: 2, en pausa.");
    expect(t.ai_connect_owners_only("fondo")).toBe("En tu fondo, solo los dueños pueden conectar una IA. Si quieres conectar la tuya, pídele a un dueño que lo permita para todas las personas.");
    expect(t.ai_connect_org_disabled("startup")).toContain("para tu startup");
  });
});
function entidadArg(key: string, entidad: string): string {
  return ["ai_connect_org_disabled", "ai_connect_owners_only", "ai_connect_owners_unknown", "ai_connections_empty_help"].includes(key) ? entidad : "Acme";
}
