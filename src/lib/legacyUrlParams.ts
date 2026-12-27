import { hasOwn } from "@/lib/hasOwn";
// Parámetros de URL y valores de pestaña: nombres en inglés. Un enlace viejo (guardado, de un correo o del
// backend) con los nombres en español se reescribe al nuevo antes de que cualquier pantalla lo lea.
// Esta es la única tabla de equivalencias; el montaje está en LegacyUrlGate.

// LEGACY_REMOVE_AFTER_MIGRATION: clave vieja -> clave nueva.
export const LEGACY_QUERY_KEYS: Readonly<Record<string, string>> = {
  paso: "step",
  bloque: "block",
  mes: "month",
  anio: "year",
  vista: "view",
  categoria: "category",
  empresa: "company",
  fondo: "fund",
  estado: "status",
  unirme: "join",
  invitar: "invite_startup",
  periodo: "period",
  modo: "mode",
  cohorte: "cohort",
  segmento: "segment",
  analitica: "analytics",
  carpeta: "folder",
  conectar: "connect",
  deshacer: "undo",
  nuevo: "new",
  programar: "schedule",
  revisar: "review",
  tipo: "type",
  planilla: "workbook",
  rol: "role",
  filtro: "filter",
  prioridad: "priority",
  historial: "history",
  pilar: "pillar",
};

// LEGACY_REMOVE_AFTER_MIGRATION: por clave NUEVA, valor viejo -> valor nuevo.
export const LEGACY_QUERY_VALUES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  tab: { explorar: "explore", accesos: "access" },
  view: { anual: "annual", mensual: "monthly" },
  mode: { editar: "edit", "vista-previa": "preview" },
  folder: { "sin-categorizar": "uncategorized" },
  status: { todos: "all", compartidos: "shared", borradores: "drafts" },
  section: { planillas: "sheets" },
  // Ids de bloque (?block=): Ajustes, Ajustes de la plataforma y Conexiones. Sin colisiones: cada valor viejo tiene un solo destino.
  block: {
    perfil: "profile", novedades: "news", "tu-cuenta": "your-account", organizacion: "organization", miembros: "members",
    "zona-peligro": "danger-zone", integraciones: "integrations", memoria: "memory", "conexiones-ia": "ai-connections",
    registro: "signup", enlaces: "links", invitaciones: "invitations", fondos: "funds", ajustes: "settings", legales: "legal",
    "no-enviar": "do-not-send", solicitudes: "requests", enviadas: "sent", activas: "active", historial: "history",
  },
};

// LEGACY_REMOVE_AFTER_MIGRATION: prefijos de ?panel= (el resto del valor es un id y no se toca).
export const LEGACY_PANEL_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ["compartir-documento-", "share-document-"],
  ["actividad-documento-", "activity-document-"],
  ["compartir-carpeta-", "share-folder-"],
  ["actividad-carpeta-", "activity-folder-"],
  ["fondo-", "fund-"],
];

function mapPanel(value: string): string {
  for (const [oldPrefix, newPrefix] of LEGACY_PANEL_PREFIXES) {
    if (value.startsWith(oldPrefix)) return newPrefix + value.slice(oldPrefix.length);
  }
  return value;
}

/**
 * Devuelve la query normalizada (con "?" inicial, o "" si queda vacía) o null si no había nada viejo.
 * Si ya existe la clave nueva, gana la nueva y se descarta la vieja.
 */
export function normalizeLegacySearch(search: string): string | null {
  const params = new URLSearchParams(search);
  const out = new URLSearchParams();
  let changed = false;
  const present = new Set<string>();
  for (const [key] of params) present.add(key);
  for (const [key, value] of params) {
    const newKey = hasOwn(LEGACY_QUERY_KEYS, key) ? LEGACY_QUERY_KEYS[key] : undefined;
    if (newKey) {
      changed = true;
      if (!present.has(newKey)) out.append(newKey, mapValue(newKey, value));
      continue;
    }
    const mapped = mapValue(key, value);
    if (mapped !== value) changed = true;
    out.append(key, mapped);
  }
  if (!changed) return null;
  const text = out.toString();
  return text ? `?${text}` : "";
}

function mapValue(key: string, value: string): string {
  if (key === "panel") return mapPanel(value);
  if (!hasOwn(LEGACY_QUERY_VALUES, key)) return value;
  const table = LEGACY_QUERY_VALUES[key];
  return hasOwn(table, value) ? table[value] : value;
}
