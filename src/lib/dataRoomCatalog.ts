// Guía del Data Room (decisión del dueño, 2026-12-15, ADR-0092): los documentos que un fondo pide en el due
// diligence de pre-seed y seed. Catálogo fijo en el código (no lo edita el admin en esta versión). No crea nada:
// cada ítem se tacha cuando existe un documento subido con su `catalog_key`, que el servidor guarda tal cual.
// Nombres en inglés, como se usan en la industria (decisión del dueño); la descripción, en trato de tú (D104).

export type Criticality = "critical" | "important" | "recommended";

export const CRITICALITY_LABELS: Record<Criticality, string> = {
  critical: "Crítico",
  important: "Importante",
  recommended: "Recomendado",
};

export type CatalogCategory = {
  /** Misma clave que las categorías legacy: su carpeta migrada tiene id `${company_id}_${key}`. */
  key: "corporate" | "equity_cap_table" | "ip_legal" | "financials" | "contracts_hr" | "pitch";
  name: string;
};

export type CatalogDocument = {
  key: string;
  category: CatalogCategory["key"];
  name: string;
  contains: string;
  criticality: Criticality;
  /** Documento equivalente para sociedades de LatAm, cuando el nombre es de una sociedad en Delaware. */
  latam?: string;
};

export const CATALOG_CATEGORIES: CatalogCategory[] = [
  { key: "corporate", name: "Corporate" },
  { key: "equity_cap_table", name: "Cap Table & Equity" },
  { key: "ip_legal", name: "IP & Legal" },
  { key: "financials", name: "Financials" },
  { key: "contracts_hr", name: "Contracts & HR" },
  { key: "pitch", name: "Pitch" },
];

export const CATALOG_DOCUMENTS: CatalogDocument[] = [
  { key: "certificate_of_incorporation", category: "corporate", name: "Certificate of Incorporation", contains: "La constitución de la sociedad y su jurisdicción.", criticality: "critical", latam: "En Argentina: instrumento constitutivo inscripto (IGJ o registro provincial). En otros países: escritura de constitución inscripta." },
  { key: "bylaws", category: "corporate", name: "Bylaws", contains: "Las reglas de gobierno de la sociedad, vigentes.", criticality: "critical", latam: "En Argentina y otros países: estatuto social." },
  { key: "tax_id", category: "corporate", name: "Tax ID (EIN)", contains: "La constancia de inscripción tributaria.", criticality: "important", latam: "En Argentina: CUIT. En otros países: RUT (Chile, Uruguay, Colombia), RFC (México) o CNPJ (Brasil)." },
  { key: "board_resolutions", category: "corporate", name: "Board resolutions", contains: "Las aprobaciones relevantes: emisiones, rondas y nombramientos.", criticality: "important", latam: "En Argentina: actas de directorio y asamblea en libros rubricados. En otros países: actas de directorio y asamblea." },
  { key: "corporate_structure_chart", category: "corporate", name: "Corporate structure chart", contains: "El holding, las subsidiarias y el país de cada entidad.", criticality: "recommended" },

  { key: "cap_table", category: "equity_cap_table", name: "Fully diluted cap table", contains: "Los socios, sus porcentajes y las opciones, actualizado a la fecha.", criticality: "critical" },
  { key: "founder_vesting", category: "equity_cap_table", name: "Founder vesting agreements", contains: "El vesting firmado por cada founder, con cliff.", criticality: "critical" },
  { key: "safes_and_prior_rounds", category: "equity_cap_table", name: "SAFEs, convertible notes and prior rounds", contains: "Los montos, caps, descuentos y documentos firmados.", criticality: "critical", latam: "En Argentina: SAFE local, mutuo convertible o aporte irrevocable. En otros países: SAFE local o nota convertible." },
  { key: "esop", category: "equity_cap_table", name: "Employee option plan (ESOP)", contains: "El pool aprobado y las opciones otorgadas.", criticality: "important" },
  { key: "shareholders_agreement", category: "equity_cap_table", name: "Shareholders Agreement", contains: "Los derechos de los socios, las preferencias, el drag along y el tag along.", criticality: "important", latam: "En Argentina: pacto de socios o convenio de accionistas. En otros países: pacto de accionistas." },

  { key: "founder_ip_assignment", category: "ip_legal", name: "Founder IP assignment", contains: "La cesión de propiedad intelectual firmada por cada founder a la sociedad.", criticality: "critical" },
  { key: "team_ip_assignment", category: "ip_legal", name: "Employee and contractor IP assignment", contains: "La cláusula o el acuerdo de cesión de lo que desarrolla el equipo.", criticality: "critical" },
  { key: "trademarks_domains_patents", category: "ip_legal", name: "Trademarks, domains and patents", contains: "La titularidad a nombre de la sociedad.", criticality: "important" },
  { key: "ndas_and_litigation", category: "ip_legal", name: "NDAs and litigation", contains: "Los NDAs clave y la declaración de juicios o reclamos.", criticality: "recommended" },

  { key: "financial_statements", category: "financials", name: "Financial statements (P&L, balance sheet, cash flow)", contains: "Los últimos 12 meses, o desde el inicio.", criticality: "critical" },
  { key: "financial_model", category: "financials", name: "Financial model (3 to 5 years)", contains: "Las proyecciones con sus supuestos explícitos.", criticality: "critical" },
  { key: "burn_and_runway", category: "financials", name: "Burn rate and runway", contains: "El gasto mensual y los meses de caja disponibles.", criticality: "important" },
  { key: "use_of_funds", category: "financials", name: "Use of funds", contains: "En qué inviertes el capital de la ronda y qué hitos alcanzas.", criticality: "important" },
  { key: "tax_status", category: "financials", name: "Tax status", contains: "Las constancias al día y las deudas fiscales, si las hay.", criticality: "recommended" },

  { key: "customer_contracts", category: "contracts_hr", name: "Key customer contracts", contains: "Los contratos de tus principales clientes por facturación.", criticality: "important" },
  { key: "supplier_contracts", category: "contracts_hr", name: "Key supplier contracts", contains: "Los proveedores críticos para operar.", criticality: "recommended" },
  { key: "team_contracts", category: "contracts_hr", name: "Team contracts", contains: "Los contratos laborales y de contractors.", criticality: "important" },

  { key: "pitch_deck", category: "pitch", name: "Pitch deck", contains: "La versión vigente para inversores.", criticality: "critical" },
  { key: "one_pager", category: "pitch", name: "Executive one-pager", contains: "El resumen de una página de tu startup.", criticality: "critical" },
  { key: "team_memo", category: "pitch", name: "Team memo", contains: "Los founders, sus roles y su trayectoria.", criticality: "recommended" },
  { key: "customer_references", category: "pitch", name: "Customer references", contains: "Contactos o testimonios verificables.", criticality: "recommended" },
];

export const CRITICAL_TOTAL = CATALOG_DOCUMENTS.filter((d) => d.criticality === "critical").length;

/** Un ítem está cubierto si hay un documento con su clave y con archivo (subido o verificado). */
export function coveredCatalogKeys(documents: ReadonlyArray<{ catalog_key?: string | null; status: string }>): Set<string> {
  const out = new Set<string>();
  for (const d of documents) if (d.catalog_key && d.status !== "missing") out.add(d.catalog_key);
  return out;
}

/**
 * Carpeta donde va un ítem: la carpeta migrada de su categoría (`${companyId}_${key}`), o una carpeta en la raíz con el
 * mismo nombre. null: hay que crearla. Nunca se elige por un nombre dentro de una subcarpeta.
 */
export function findCategoryFolderId(
  category: CatalogCategory,
  companyId: string,
  folders: ReadonlyArray<{ id: string; name: string; parent_folder_id: string | null }>
): string | null {
  const legacy = folders.find((f) => f.id === `${companyId}_${category.key}`);
  if (legacy) return legacy.id;
  const byName = folders.find((f) => f.parent_folder_id === null && f.name.trim().toLowerCase() === category.name.toLowerCase());
  return byName?.id ?? null;
}
