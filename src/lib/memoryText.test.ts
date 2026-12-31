import { describe, expect, it } from "vitest";
import {
  archivedCount,
  entityOf,
  memoryText as t,
  nameOf,
  askShorten,
  askArchive,
  askChange,
  askPropose,
  askProposeLower,
  revertConfirmAction,
  revertConfirmBody,
  revertDone,
  revertPartial,
} from "@/lib/memoryText";

const con = { hasConnection: true, entity: "startup" as const };
const sin = { hasConnection: false, entity: "fondo" as const };

/** Evalúa cada entrada del catálogo con variables de prueba y devuelve todos los textos resultantes. */
function allTexts(): string[] {
  const out: string[] = [];
  const name = "Ana";
  for (const value of Object.values(t) as unknown[]) {
    if (typeof value === "string") out.push(value);
    else if (value && typeof value === "object") out.push(...(Object.values(value) as string[]));
    else if (typeof value === "function") {
      const fn = value as (...a: unknown[]) => unknown;
      const tries: unknown[][] = [
        ["Acme"], ["Acme", "Cliente"], [3], [3, false], [3, true], [1, false], [con], [sin], ["startup"], ["fondo"], [name],
        ["01/02/2026", name, "Cliente"], ["01/02/2026", "Cliente"], ["01/02/2026", null], [name, "Cliente"], [null, "Cliente"],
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
    expect(t.memory_intro("Acme")).toContain("de Acme que tu equipo confirmó");
    expect(t.memory_connections_line(2)).toBe("Tus conexiones con Claude: 2.");
    expect(t.memory_connections_line(0)).toBe("No tienes conexiones con Claude.");
  });

  it("proposal_origin usa nombre, cliente entre comillas angulares y 'una persona que ya no está' si el nombre es null", () => {
    expect(t.proposal_origin("1 ene", "Ana", "Acme IA")).toBe(
      "Propuesta el 1 ene desde la conexión de Ana, que se identifica como «Acme IA». Puede venir de un texto que leyó esa conexión: revísala antes de confirmar."
    );
    expect(t.proposal_origin("1 ene", null, "X")).toContain("la conexión de una persona que ya no está,");
    expect(t.proposal_origin_own("1 ene", "X")).toContain("desde tu conexión");
    expect(t.proposal_origin_no_connection("1 ene", null)).toContain("por una persona que ya no está.");
    expect(nameOf("   ")).toBe("una persona que ya no está");
  });

  it("rótulos de motivo y fragmento van aparte del valor y sin comillas", () => {
    expect(t.proposal_reason_label).toBe("Motivo anotado al proponer, sin verificar");
    expect("reason_by_person_label" in t).toBe(false);
    expect(t.proposal_fragment_label).toBe("Texto de origen, sin verificar");
    expect(t.third_party_label).toBe("Texto propuesto");
  });

  it("las frases marcan cada texto de tercero (nombre y cliente) y sin marca quedan como texto plano", () => {
    const m = (x: string) => `[${x}]`;
    expect(t.proposal_origin("1 ene", "Ana", "IA", m)).toContain("la conexión de [Ana], que se identifica como «[IA]».");
    expect(t.proposal_origin_no_connection("1 ene", null, m)).toContain("por [una persona que ya no está].");
    expect(t.entry_confirmed_by("Beto", m)).toBe("Confirmada por [Beto].");
    expect(t.revert_other_hint).toBe("Si esta conexión sigue conectada, puede volver a proponer. Quien la conectó puede desconectarla en Configuración, pestaña Integraciones.");
    expect(t.revert_all_edited_title("Ana", m)).toBe("Lo que anotó la conexión de [Ana]");
    expect(t.revert_all_edited_title(null, m)).toBe("Lo que anotó esta conexión");
    expect(t.revert_confirm_title("Ana", m)).toBe("Deshacer lo que anotó la conexión de [Ana]");
    expect(t.revert_confirm_title(null, m)).toBe("Deshacer lo que anotó esta conexión");
    expect(t.revert_button).toBe("Deshacer todo lo que anotó esta conexión");
  });

  it("rótulos de acción y tipo: conocidos y desconocidos", () => {
    expect(t.action_labels.create).toBe("Nueva entrada");
    expect(t.type_labels.metric_rule).toBe("Regla de métrica");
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
    expect(askPropose(con)).toBe("Pídele a Claude que la proponga de nuevo.");
    expect(askPropose(sin)).toBe("Pídele a alguien de tu fondo que tenga Claude conectado que la proponga de nuevo.");
    expect(askChange(con)).toBe("Pídele a Claude que cambie la que ya está.");
    expect(askArchive(sin)).toContain("archive alguna entrada que ya no uses");
    expect(askShorten(con)).toBe("Pídele a Claude que la acorte o que archive alguna entrada");
    expect(askProposeLower(con)).toBe("pídele a Claude que la proponga de nuevo.");
    expect(t.entries_limit(sin)).toBe(
      "La memoria de tu fondo llegó al máximo de entradas. Pídele a alguien de tu fondo que tenga Claude conectado que archive alguna entrada que ya no uses y vuelve a confirmar."
    );
    expect(t.proposal_expired(con)).toBe("Esta propuesta venció sin confirmarse. Pídele a Claude que la proponga de nuevo.");
  });

  it("deshacer: cuerpo y acción según n, truncado y casilla", () => {
    // Sección 3 del diseño: no se promete reinstalar lo reemplazado (hoy solo vuelve lo escrito por una persona).
    expect(revertConfirmBody(3, false, con)).toMatch(/^Se archivará lo que anotó esta conexión y se descartarán sus propuestas pendientes\./);
    expect(revertConfirmBody(3, false, con)).toContain("Lo que una persona de tu equipo editó después no se toca");
    expect(revertConfirmBody(3, false, con)).not.toContain("había reemplazado");
    expect(revertConfirmBody(400, true, sin)).toBe(revertConfirmBody(3, false, con));
    expect(revertConfirmAction(1, false)).toBe("Deshacer 1 entrada");
    expect(revertConfirmAction(4, false, true)).toBe("Deshacer 4 entradas y desconectar");
    expect(revertConfirmAction(1, false, true)).toBe("Deshacer 1 entrada y desconectar");
    expect(revertConfirmAction(100, true)).toBe("Deshacer al menos 100 entradas");
  });

  it("resultado de deshacer: con y sin descartadas, parcial con y sin permiso", () => {
    expect(revertDone(3, 0)).toBe("Se archivaron 3 entradas de esta conexión.");
    expect(revertDone(3, 2)).toBe("Se archivaron 3 entradas y se descartaron 2 propuestas de esta conexión.");
    expect(revertDone(1, 0)).toBe("Se archivó 1 entrada de esta conexión.");
    expect(revertDone(1, 1)).toBe("Se archivó 1 entrada y se descartó 1 propuesta de esta conexión.");
    expect(revertPartial(1, 1, 0, "startup")).toBe("Se archivó 1 entrada de esta conexión. 1 no se tocó porque ya había cambiado.");
    expect(revertPartial(3, 2, 0, "startup")).toBe("Se archivaron 3 entradas de esta conexión. 2 no se tocaron porque ya habían cambiado.");
    // omitidas_sin_permiso está contenida en omitidas: no se suma ni se repite.
    expect(revertPartial(3, 2, 1, "startup")).toBe("Se archivaron 3 entradas de esta conexión. 1 no se tocó porque ya había cambiado. 1 solo la puede deshacer el dueño de tu startup.");
    expect(revertPartial(3, 3, 3, "fondo")).toBe("Se archivaron 3 entradas de esta conexión. 3 solo las puede deshacer el dueño de tu fondo.");
    expect(revertPartial(0, 2, 0, "startup")).toBe("2 no se tocaron porque ya habían cambiado.");
    expect(revertPartial(0, 1, 1, "startup", 2)).toBe("Se descartaron 2 propuestas de esta conexión. 1 solo la puede deshacer el dueño de tu startup.");
    expect(revertPartial(0, 2, 0, "startup")).not.toContain("Se archivaron 0");
  });

  it("entidad según el rol", () => {
    expect(entityOf("investor")).toBe("fondo");
    expect(entityOf("user")).toBe("startup");
    expect(t.memory_empty("fondo")).toContain("la memoria de tu fondo.");
    expect(t.confirm_not_allowed_state("startup")).toBe("Solo el dueño de tu startup confirma la memoria.");
  });

  it("conexiones: cliente vacío, último uso nulo y organización en los textos", () => {
    expect(t.ai_connection_client("")).toBe("Conexión sin nombre");
    expect(t.ai_connection_client("Claude")).toBe("Se identifica como «Claude»");
    expect(t.ai_connection_last_use(null)).toBe("Todavía no la usaste");
    expect(t.ai_disconnect_body("Acme")).toContain("métricas y la memoria de Acme");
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
    expect(t.ai_connections_title).toBe("Conectar con Claude");
    expect(t.ai_connections_list_label).toBe("Tus conexiones");
    expect(t.ai_owners_only_confirm_action).toBe("Permitir solo a los dueños");
    expect(t.ai_who_can_connect_saving).toBe("Guardando…");
    expect(t.ai_disconnecting).toBe("Desconectando…");
    expect(t.ai_disconnect_title("")).toBe("Desconectar una conexión sin nombre");
    expect(t.ai_disconnect_title("X")).toBe("Desconectar la conexión que se identifica como «X»");
  });
});

describe("Conectar con Claude: sin instrucciones repetidas y sin Premium para el fondo", () => {
  it("no quedan los textos viejos de instrucciones", () => {
    expect("ai_connect_how" in t).toBe(false);
    expect("ai_connect_first_step" in t).toBe(false);
  });
  it("la frase de prueba depende del rol y el fondo nunca ve métricas propias", () => {
    expect(t.ai_connect_test_phrase("fondo")).toBe("Para probar, pregúntale: «¿Qué startups tengo conectadas?»");
    expect(t.ai_connect_test_phrase("fondo")).not.toMatch(/mis métricas|tengo cargadas/);
    expect(t.ai_connect_test_phrase("startup")).toContain("¿Qué métricas tengo cargadas?");
  });
  it("lo del fondo no menciona Premium", () => {
    const fundTexts = [...t.ai_can_do_fund, t.ai_can_do_fund_not_yet, t.ai_connect_owners_only("fondo"), t.ai_connect_org_disabled("fondo"), t.ai_connect_test_phrase("fondo")];
    for (const s of fundTexts) expect(s).not.toMatch(/premium/i);
  });
});

describe("terminología: ningún texto del bloque Conexiones de IA ni de su línea en Memoria dice organización", () => {
  it("ai_* y memory_connections_*, con startup y con fondo", () => {
    for (const entity of ["startup", "fondo"] as const) {
      for (const [key, value] of Object.entries(t)) {
        if (!key.startsWith("ai_") && !key.startsWith("memory_connections")) continue;
        const out = typeof value === "function" ? (value as (...a: unknown[]) => unknown)(key === "ai_connection_last_use" ? null : key.includes("entidad") ? entity : entityArg(key, entity), entity) : value;
        expect(String(out), key).not.toMatch(/organizaci/i);
      }
    }
  });
  it("línea de Memoria en pausa y textos con entidad", () => {
    expect(t.memory_connections_line_paused(2)).toBe("Tus conexiones con Claude: 2, en pausa.");
    expect(t.ai_connect_owners_only("fondo")).toBe("En tu fondo, solo los dueños pueden conectar Claude. Si quieres conectarlo, pídele a un dueño que lo permita para todas las personas.");
    expect(t.ai_connect_org_disabled("startup")).toContain("para tu startup");
  });
});
function entityArg(key: string, entity: string): string {
  return ["ai_connect_org_disabled", "ai_connect_owners_only", "ai_connect_owners_unknown", "ai_connect_first_step"].includes(key) ? entity : "Acme";
}
