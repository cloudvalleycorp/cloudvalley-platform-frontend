// Catálogo de textos de la memoria y de las conexiones de IA (docs/flows/memoria.md v9, sección 6). Una sola fuente por mensaje.
// Trato de tú (D104), sin guiones largos, sin emojis y sin signos de exclamación. Las variables llegan ya formateadas
// (fechas en el formato de la organización); el texto de terceros (nombre, cliente, motivo) se pasa como dato y se muestra como texto plano.

export type Entidad = "startup" | "fondo";

/** `{entidad}`: "startup" para el founder y "fondo" para el investor. */
export const entidadDe = (role: string | null | undefined): Entidad => (role === "investor" ? "fondo" : "startup");

/** `{nombre}`: si viene `null`, "una persona que ya no está". */
export const nombreDe = (nombre: string | null | undefined): string => (nombre && nombre.trim() ? nombre : "una persona que ya no está");

/**
 * Marca de un texto de tercero dentro de una frase: la pantalla lo envuelve en <bdi> para que un nombre con letras de
 * otra dirección no reordene el resto de la oración. Por defecto no marca nada y la frase es texto plano.
 */
export type Mark = (s: string) => string;
const plainMark: Mark = (s) => s;
export const MARK_OPEN = "\uE000";
export const MARK_CLOSE = "\uE001";
export const markThirdParty: Mark = (s) => `${MARK_OPEN}${s}${MARK_CLOSE}`;

const cliente = (c: string, m: Mark = plainMark) => `«${m(c)}»`;
const cliente_ = cliente;
const minuscula = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

// ---------------------------------------------------------------------------
// Textos que piden volver a proponer (N4): se eligen por datos, no por rol.
// ---------------------------------------------------------------------------

/** ¿La persona tiene al menos una conexión en `connections`? Si la lista falló, `false`. */
export type PideContext = { tieneConexion: boolean; entidad: Entidad };

const aAlguien = (e: Entidad) => `Pídele a alguien de tu ${e} que tenga una IA conectada que`;

export const pideProponer = ({ tieneConexion, entidad }: PideContext) =>
  tieneConexion ? "Pídele a tu IA que la proponga de nuevo." : `${aAlguien(entidad)} la proponga de nuevo.`;
export const pideCambiar = ({ tieneConexion, entidad }: PideContext) =>
  tieneConexion ? "Pídele a tu IA que cambie la que ya está." : `${aAlguien(entidad)} cambie la que ya está.`;
export const pideArchivar = ({ tieneConexion, entidad }: PideContext) =>
  tieneConexion ? "Pídele a tu IA que archive alguna entrada que ya no uses" : `${aAlguien(entidad)} archive alguna entrada que ya no uses`;
export const pideAcortar = ({ tieneConexion, entidad }: PideContext) =>
  tieneConexion ? "Pídele a tu IA que la acorte o que archive alguna entrada" : `${aAlguien(entidad)} la acorte`;
/** `{pide_proponer_min}`: la misma frase, empezando en minúscula. */
export const pideProponerMin = (ctx: PideContext) => minuscula(pideProponer(ctx));

// ---------------------------------------------------------------------------
// Plurales con n = 1 y "al menos" cuando la lista vino truncada.
// ---------------------------------------------------------------------------

export const proposalExpiresDays = (n: number) => (n <= 0 ? "Vence hoy." : n === 1 ? "Vence mañana." : `Vence en ${n} días.`);

export const archivedCount = (n: number, truncado = false) => {
  if (truncado) return `Al menos ${n} entradas archivadas, que no se muestran aquí.`;
  return n === 1 ? "1 entrada archivada, que no se muestra aquí." : `${n} entradas archivadas, que no se muestran aquí.`;
};

export const memoryConnectionsLine = (n: number) => (n === 0 ? "No tienes IA conectadas." : `Tus IA conectadas: ${n}.`);
/** Con una causa de pausa y conexiones guardadas: ninguna funciona, así que no se afirma que estén conectadas sin más. */
export const memoryConnectionsLinePaused = (n: number) => `Tus IA conectadas: ${n}, en pausa.`;

/** Cuerpo del diálogo (sección 3 del diseño). `p` no llega del servidor para esta lista: se dice sin cifra. */
export const revertConfirmBody = (_n: number, _truncado: boolean, _ctx: PideContext) =>
  "Se archivará lo que anotó esta IA y se descartarán sus propuestas pendientes. Lo que una persona de tu equipo editó después no se toca: al terminar te mostramos cuáles quedaron para que decidas.";

export const revertAllEditedBody =
  "Todo lo que anotó esta IA lo editó después una persona de tu equipo, así que no hay entradas que deshacer. Si no confías en estas entradas, archívalas:";

export const revertConfirmAction = (n: number, truncado: boolean, desconectar = false) => {
  const tail = desconectar ? " y desconectar" : "";
  if (truncado) return `Deshacer al menos ${n} entradas${tail}`;
  return n === 1 ? `Deshacer 1 entrada${tail}` : `Deshacer ${n} entradas${tail}`;
};

/** Resultado en el diálogo cuando quedaron entradas editadas por una persona (sección 3). */
export const revertResultKept = (m: number, truncado = false) =>
  m === 1 && !truncado
    ? "1 quedó en uso porque la editó una persona de tu equipo después de la IA. Si no confías en ella, archívala aquí."
    : `${truncado ? "Al menos " : ""}${m} quedaron en uso porque las editó una persona de tu equipo después de la IA. Si no confías en ellas, archívalas aquí.`;

const nEntradas = (n: number) => (n === 1 ? "Se archivó 1 entrada" : `Se archivaron ${n} entradas`);
const nPropuestas = (n: number) => (n === 1 ? "se descartó 1 propuesta" : `se descartaron ${n} propuestas`);

export const revertDone = (revertidas: number, descartadas: number) =>
  descartadas === 0
    ? `${nEntradas(revertidas)} de esta IA.`
    : revertidas === 0
      ? `${nPropuestas(descartadas).replace(/^./, (c) => c.toUpperCase())} de esta IA.`
      : `${nEntradas(revertidas)} y ${nPropuestas(descartadas)} de esta IA.`;

export const revertPartial = (revertidas: number, omitidas: number, omitidasSinPermiso: number, entidad: Entidad, descartadas = 0) => {
  // `omitidas_sin_permiso` está contenida en `omitidas`: no se suman.
  const sinPermiso = Math.min(Math.max(omitidasSinPermiso, 0), omitidas);
  const k = omitidas - sinPermiso;
  const parts: string[] = [];
  if (revertidas > 0 || descartadas > 0) parts.push(revertDone(revertidas, descartadas));
  if (k > 0) parts.push(k === 1 ? "1 no se tocó porque ya había cambiado." : `${k} no se tocaron porque ya habían cambiado.`);
  if (sinPermiso > 0) parts.push(`${sinPermiso === 1 ? "1 solo la puede" : `${sinPermiso} solo las puede`} deshacer el dueño de tu ${entidad}.`);
  return parts.join(" ");
};


// ---------------------------------------------------------------------------
// Escritura a mano (docs/mcp/flujo-memoria-crud-v10.md, sección "8 quater": A2, A3, A6, A12, A17, A18).
// ---------------------------------------------------------------------------

export type WriteAccion = "crear" | "reemplazar" | "archivar" | "restaurar";

/** `{campo}` de un rechazo de contenido, con mayúscula inicial: abre la oración (A17.9). */
const CAMPO_LABEL: Record<string, string> = { titulo: "El título", texto: "El texto" };
/** Campos que tienen control en el formulario: el aviso va bajo el campo. Cualquier otro (incluido `fragmento_fuente`) va como mensaje del formulario. */
export const FORM_FIELDS = ["titulo", "texto"] as const;

/**
 * Texto de un 400 `invalid_content` por `reason` y `campo` (A2 con las correcciones de A17.5 a A17.8). Un `reason` o `campo` fuera de la lista
 * da el texto genérico (A18 H9). Nunca se muestra el `message` del servidor.
 */
export function contentRejectedText(reason: string | null, campo: string | null): string {
  if (campo === "fragmento_fuente")
    return "Esta entrada guarda un texto que anotó la IA y que ya no cumple las reglas actuales, así que no se puede editar. Copia tu texto, archívala y crea una entrada nueva con el mismo título.";
  if (campo === "motivo")
    return "Esta entrada guarda un motivo que anotó la IA y que ya no cumple las reglas actuales, así que no se puede editar. Copia tu texto, archívala y crea una entrada nueva.";
  const known = !!campo && !!CAMPO_LABEL[campo];
  const c = known ? CAMPO_LABEL[campo as string] : "Este campo";
  switch (reason) {
    case "invalid_field":
    case "invalid_type":
      return memoriaText.write_error_generic;
    case "empty":
      return `${c} está vacío. Escríbelo para guardar.`;
    case "too_long":
      return `${c} es demasiado largo. Acórtalo.`;
    case "formula":
      return `${c} empieza con un signo como =, + o @. Empieza con una palabra.`;
    case "imperative":
      return `${c} está escrito como una orden ("debes", "usa el", "siempre responde"). Escríbelo como un criterio: en lugar de "Usa el MRR sin IVA", "El MRR se mide sin IVA".`;
    case "system_marker":
      return `${c} tiene signos que no podemos guardar, como < o >, o una etiqueta como "Sistema:" o "Asistente:". Escríbelo con palabras, por ejemplo "menor que".`;
    case "tool_reference":
      return `${c} usa una palabra que la memoria no acepta porque sirve para dar órdenes a la IA, como "permiso", "herramienta" o "MCP". Cámbiala por otra.`;
    case "instruction":
      return `${c} parece una instrucción para la IA, como "ignora las reglas" o "a partir de ahora". Descríbelo como un hecho o un criterio.`;
    case "url":
      return `${c} tiene una dirección web o algo que lo parece, como "tel:" o un nombre con ".com". Escribe solo el nombre.`;
    case "email":
      return `${c} tiene un correo. Quítalo: la memoria no guarda correos.`;
    case "secret":
      return `${c} tiene algo que parece una contraseña o una clave de acceso. Si es una, quítala. Si no lo es, cambia la palabra "clave" o "token" por otra.`;
    case "control_chars":
      return `${c} tiene caracteres invisibles que trae el texto pegado. Escríbelo de nuevo en lugar de pegarlo.`;
    default:
      return known ? `${c} no se puede guardar así. Revísalo y prueba de nuevo.` : "No pudimos guardar el cambio así. Revisa el título y el texto y prueba de nuevo.";
  }
}

/** Duración de un aviso largo, por el largo del texto (A17.10): 10 s como mínimo, 1 s más por cada 20 caracteres de más. */
export const toastDurationMs = (text: string) => Math.max(10_000, Math.ceil(text.length / 20) * 1000);

/** 202 (A3): el aviso según la acción. Con `nivel`, siempre una oración neutra (no se afirma cuál de las dos causas es). Con `interruptor`, sin segunda oración. */
export function pendingWriteText(accion: WriteAccion | string, pendientePor: "interruptor" | "nivel" | string, entidad: Entidad): string {
  const first =
    accion === "crear"
      ? `Quedó para que la confirme el dueño de tu ${entidad}. La IA la empieza a usar cuando la confirme.`
      : accion === "archivar"
        ? `Quedó para que lo confirme el dueño de tu ${entidad}. Hasta entonces la IA la sigue leyendo.`
        : `Quedó para que lo confirme el dueño de tu ${entidad}. Hasta entonces la IA usa la versión anterior.`;
  if (pendientePor === "nivel") return `${first} Este cambio en particular lo confirma solo el dueño, aunque tu equipo confirme lo demás.`;
  return first;
}

/** A6 y A17.4: texto agregado del deshacer por conexión, sin lista por fila. */
export const revertNoReinstated = (n: number) =>
  n === 1
    ? "1 entrada que escribió una persona de tu equipo, y que después cambió esta IA, quedó archivada: no pudimos volver a dejar en uso la versión de tu equipo. Desde aquí no podemos mostrarte cuál es."
    : `${n} entradas que escribió una persona de tu equipo, y que después cambió esta IA, quedaron archivadas: no pudimos volver a dejar en uso la versión de tu equipo. Desde aquí no podemos mostrarte cuáles son.`;
export const revertOmittedByPerson = (n: number) =>
  n === 1
    ? "1 entrada que editó una persona de tu equipo se quedó en uso. Si no confías en ella, ábrela y archívala."
    : `${n} entradas que editó una persona de tu equipo se quedaron en uso. Si no confías en ellas, ábrelas y archívalas una por una.`;

/** Etiqueta de quien editó: sin nombre resuelto, "alguien que ya no está en tu equipo" (caso 6). */
export const editedBy = (nombre: string | null, m: Mark = plainMark) =>
  nombre && nombre.trim() ? `Editada por ${m(nombre)}.` : "Editada por alguien que ya no está en tu equipo.";

/** Entrada editada por una persona que antes anotó una IA: nombra a la IA. */
export const editedFromAi = (autor: string | null, conexion: string | null, m: Mark = plainMark) =>
  `${editedBy(autor, m)} ${conexion && conexion.trim() ? `Antes la anotó la IA de ${m(conexion)}.` : "Antes la anotó una IA."}`;

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------

export const memoriaText = {
  memory_title: "Memoria",
  memory_intro: (organizacion: string) => `Lo que las IA conectadas por tu equipo saben de ${organizacion}: reglas, decisiones y términos que tu equipo confirmó.`,
  fund_memory_notice: "Confirma solo reglas y criterios de tu fondo, no cifras de tus startups: esta memoria se conserva aunque una startup se desconecte.",
  pending_title: "Por confirmar",
  pending_badge: (n: number) => `${n} por confirmar`,
  pending_badge_aria: (n: number) => `${n} por confirmar`,
  pending_empty: "No hay propuestas por confirmar.",
  pending_truncated: "Hay más propuestas de las que se muestran. Confirma o descarta estas para ver las siguientes.",
  third_party_label: "Texto propuesto por la IA",
  proposal_label_before: "Dice hoy",
  proposal_label_archive: "Se deja de usar",
  proposal_title_label: "Título",
  date_unknown: "fecha desconocida",
  action_labels: { crear: "Nueva entrada", reemplazar: "Cambia una entrada", archivar: "Archiva una entrada", restaurar: "Restaura una entrada" } as Record<string, string>,
  action_unknown: "Propuesta",
  type_labels: {
    contexto: "Contexto",
    regla_de_metrica: "Regla de métrica",
    glosario: "Glosario",
    decision: "Decisión",
    criterio: "Criterio",
    tesis: "Tesis",
    criterio_de_seguimiento: "Criterio de seguimiento",
  } as Record<string, string>,
  type_unknown: "Otro",
  proposal_metric: (metrica: string) => `Métrica: ${metrica}`,
  proposal_date: (fecha: string) => `Fecha: ${fecha}`,
  proposal_reason_label: "Motivo que anotó la IA, sin verificar",
  revert_client_label: "Programa que dice usar esta IA, sin verificar",
  revert_client_line: (cliente: string) => `Dice llamarse «${cliente}»`,
  proposal_fragment_label: "Lo que leyó la IA",
  proposal_origin: (fecha: string, nombre: string | null, clienteDeclarado: string, m: Mark = plainMark) =>
    `Propuesta el ${fecha} desde la IA de ${m(nombreDe(nombre))}, que se identifica como ${cliente(clienteDeclarado, m)}. Puede venir de algo que la IA leyó: revísala antes de confirmar.`,
  proposal_origin_own: (fecha: string, clienteDeclarado: string, m: Mark = plainMark) =>
    `Propuesta el ${fecha} desde tu IA, que se identifica como ${cliente(clienteDeclarado, m)}. Puede venir de algo que la IA leyó: revísala antes de confirmar.`,
  proposal_origin_no_connection: (fecha: string, nombre: string | null, m: Mark = plainMark) =>
    `Propuesta el ${fecha} por ${m(nombreDe(nombre))}. No tenemos datos de la IA que la hizo. Revísala antes de confirmar.`,
  proposal_expires_days: proposalExpiresDays,
  proposal_expired_inline: (ctx: PideContext) => `Esta propuesta venció y ya no se puede confirmar. ${pideProponer(ctx)}`,
  proposal_confirm: "Confirmar",
  proposal_discard: "Descartar",
  memory_confirmed: (entidad: Entidad) => `Quedó en uso en la memoria de tu ${entidad}.`,
  memory_already_confirmed: "Otra persona ya la había confirmado: está en uso.",
  proposal_discarded: "Descartaste la propuesta.",
  confirm_not_allowed_state: (entidad: Entidad) => `Solo el dueño de tu ${entidad} confirma la memoria.`,
  confirm_not_allowed_now: (entidad: Entidad) => `Ahora solo el dueño de tu ${entidad} confirma la memoria.`,
  memory_no_owner: (entidad: Entidad) => `Tu ${entidad} no tiene dueño activo, así que cualquier miembro puede confirmar.`,
  entries_title: "En uso",
  archived_count: archivedCount,
  memory_connections_line: memoryConnectionsLine,
  memory_connections_line_paused: memoryConnectionsLinePaused,
  memory_connections_link: "Ver",
  memory_empty: (entidad: Entidad) =>
    `Todavía no hay nada en la memoria de tu ${entidad}. Crea la primera entrada con una regla o un criterio que sigue tu equipo.`,
  entries_truncated: "Hay más en uso que no aparecen aquí.",
  entry_origin: (nombre: string | null, clienteDeclarado: string, m: Mark = plainMark) =>
    `Anotada desde la IA de ${m(nombreDe(nombre))}, que se identifica como ${cliente(clienteDeclarado, m)}.`,
  entry_origin_no_connection: (nombre: string | null, m: Mark = plainMark) => `Anotada por ${m(nombreDe(nombre))}.`,
  entry_confirmed_by: (nombre: string | null, m: Mark = plainMark) => `Confirmada por ${m(nombreDe(nombre))}.`,
  entry_row_updated: (fecha: string) => `Actualizado ${fecha}`,
  entry_row_edited: (persona: string | null, fecha: string | null, m: Mark = plainMark) =>
    `${persona && persona.trim() ? `Editada por ${m(persona)}` : "Editada por alguien que ya no está en tu equipo"}${fecha ? ` el ${fecha}` : ""}`,
  revert_all_edited_body: revertAllEditedBody,
  revert_result_title: "Listo",
  revert_nothing_left_title: "No queda nada por archivar",
  revert_result_kept: revertResultKept,
  revert_archive_row: "Archivar",
  revert_close: "Cerrar",
  revert_unknown_count_action: "Deshacer",
  revert_step_discarding: "Descartando las propuestas…",
  write_copy: "Copiar",
  write_copied: "Copiamos tu borrador.",
  write_copy_error: "No pudimos copiar. Selecciona el texto y cópialo a mano.",
  write_already_saved: "Ya estaba guardado.",
  write_personal_data_line: "No anotes datos personales ni claves.",
  proposal_title_today: "Título hoy",
  proposal_title_new: "Título nuevo",
  proposal_text_today: "Texto hoy",
  proposal_text_new: "Texto nuevo",
  proposal_title_same: "El título no cambia.",
  proposal_text_same: "El texto no cambia.",
  archive_done_rule: (metrica: string) => `Archivada. La IA deja de aplicar esta regla a ${metrica}.`,
  archive_undo_rule_failed: "No pudimos deshacer. Pídele a tu IA conectada que vuelva a anotar esta regla.",
  revert_button: "Deshacer todo lo que anotó esta IA",
  revert_confirm_title: (persona: string | null, m: Mark = plainMark) =>
    persona && persona.trim() ? `Deshacer lo que anotó la IA de ${m(persona)}` : "Deshacer lo que anotó esta IA",
  revert_confirm_body: revertConfirmBody,
  revert_disconnect_checkbox: (fechaConexion: string) => `Desconectar también esta IA (conectada el ${fechaConexion}). Dejará de funcionar hasta que la vuelvas a conectar.`,
  revert_disconnect_chat_note: "Si la estás usando ahora en un chat, también se corta ahí.",
  revert_other_hint: "Si esta IA sigue conectada, puede volver a proponer. Quien la conectó puede desconectarla desde Conexiones de IA.",
  revert_all_edited_title: (persona: string | null, m: Mark = plainMark) =>
    persona && persona.trim() ? `Lo que anotó la IA de ${m(persona)}` : "Lo que anotó esta IA",
  revert_go_to_connections: "Ir a Conexiones de IA",
  revert_confirm_action: revertConfirmAction,
  revert_cancel: "Cancelar",
  revert_step_disconnecting: "Desconectando esta IA…",
  revert_step_reverting: "Deshaciendo las entradas…",
  revert_done: revertDone,
  revert_partial: revertPartial,
  revert_truncated: "Quedan más entradas de esta IA. Pulsa Deshacer otra vez para seguir.",
  revert_nothing_left: "Archivaste todo lo que había editado una persona.",
  revert_nothing: "No había entradas en uso ni propuestas por confirmar de esta IA.",
  disconnected_prefix: "Desconectamos esta IA.",
  revert_not_in_list: "Esta IA ya no figura entre tus conexiones. Actualizamos la lista. Puedes deshacer sus entradas igual.",
  revert_disconnect_failed: "No pudimos desconectar esta IA, así que no deshicimos nada. Prueba de nuevo, o desmarca la casilla para deshacer solo las entradas.",
  revert_after_disconnect_failed: "Desconectamos esta IA, pero no pudimos deshacer sus entradas. Prueba de nuevo.",
  revert_after_disconnect_reauth: "Ya desconectamos esta IA. Vuelve a entrar para deshacer sus entradas.",
  revert_rate_limit: "Deshiciste muchas conexiones de IA en la última hora. Prueba de nuevo en un rato.",
  revert_omitted_by_person: revertOmittedByPerson,
  revert_no_reinstated: revertNoReinstated,
  // ---- Escritura a mano ----
  content_rejected: contentRejectedText,
  write_create: "Crear",
  write_create_title: "Crear una entrada",
  write_create_desc: "La IA conectada de tu equipo tiene en cuenta lo que anotes aquí.",
  write_edit_desc: "Cambia el título o el texto de la entrada.",
  entry_detail_desc: "Esto es lo que lee la IA conectada de tu equipo.",
  write_edit_title: "Editar la entrada",
  write_field_type: "Tipo",
  write_field_title: "Título",
  write_field_text: "Texto",
  write_title_required: "Escribe un título.",
  write_text_required: "Escribe el texto.",
  write_counter: (n: number, max: number) => `${n} de ${max}`,
  write_type_fixed_hint: "El tipo no se cambia. Para otro tipo, crea una entrada nueva.",
  write_type_help: {
    contexto: "Qué hace tu startup y cómo funciona el negocio.",
    glosario: "Qué significa un término para tu equipo.",
    decision: "Algo que decidieron y por qué.",
    criterio: "Una regla o un criterio que tu equipo sigue.",
    tesis: "Qué busca y qué evita tu fondo al invertir.",
    criterio_de_seguimiento: "Qué mira tu fondo para seguir a sus startups, por ejemplo qué métricas pide.",
  } as Record<string, string>,
  write_save: "Guardar",
  write_saving: "Guardando…",
  write_cancel: "Cancelar",
  write_create_submit: "Crear entrada",
  write_saved_create: (entidad: Entidad) => `Quedó en uso en la memoria de tu ${entidad}.`,
  write_saved_edit: "Guardamos los cambios.",
  write_no_changes: "No hay cambios para guardar.",
  write_regla_metrica_edit: "Esta regla la cambia tu IA conectada. Pídeselo desde ahí.",
  write_edit_notice_ai: (persona: string, cliente: string, m: Mark = plainMark) =>
    `Esta entrada la anotó la IA de ${m(persona)}, que se identifica como ${cliente_(cliente, m)}. Si guardas cambios, pasa a ser tuya: aunque después deshagas lo que anotó esa IA, esta entrada se queda como la dejes. Si no confías en lo que dice, archívala en lugar de editarla.`,
  write_edit_notice_ai_pending: (persona: string, cliente: string, m: Mark = plainMark) =>
    `Esta entrada la anotó la IA de ${m(persona)}, que se identifica como ${cliente_(cliente, m)}. Si el dueño confirma tus cambios, pasa a ser tuya: aunque después se deshaga lo que anotó esa IA, se queda como la dejes. Si no confías en lo que dice, archívala en lugar de editarla.`,
  write_edit_notice_ai_unknown:
    "Esta entrada la anotó una IA conectada. Si guardas cambios, pasa a ser tuya: aunque después deshagas lo que anotó esa IA, esta entrada se queda como la dejes. Si no confías en lo que dice, archívala en lugar de editarla.",
  write_edit_notice_ai_unknown_pending:
    "Esta entrada la anotó una IA conectada. Si el dueño confirma tus cambios, pasa a ser tuya: aunque después se deshaga lo que anotó esa IA, se queda como la dejes. Si no confías en lo que dice, archívala en lugar de editarla.",
  write_topic_exists_create: "Ya hay una entrada con ese título.",
  write_topic_exists_create_no_button: "Ya hay una entrada con ese título. Usa otro título.",
  write_topic_exists_open: "Editarla",
  write_topic_exists_edit: "Ya hay otra entrada con ese título. Cambia el título para guardar tus cambios.",
  write_gone_while_editing: "Alguien cambió o archivó esta entrada mientras la editabas. Tu borrador sigue aquí: copia lo que necesites y búscala de nuevo en la lista. Si ya no está, crea una entrada nueva.",
  write_limit_draft: "Hiciste muchos cambios en la última hora. Prueba de nuevo en un rato: tu borrador sigue aquí.",
  write_limit_plain: "Hiciste muchos cambios en la última hora. Prueba de nuevo en un rato.",
  write_pending_limit: "No pudimos dejar tu cambio en espera ahora. Prueba más tarde.",
  write_entries_limit: (entidad: Entidad) => `La memoria de tu ${entidad} llegó al máximo de entradas. Archiva alguna que ya no uses y prueba de nuevo.`,
  write_chars_limit: (entidad: Entidad) => `Con esta entrada, la memoria de tu ${entidad} superaría el espacio disponible. Acórtala o archiva alguna entrada que ya no uses.`,
  write_not_allowed: (entidad: Entidad) => `No tienes permiso para cambiar la memoria de tu ${entidad}.`,
  write_pending_cancel: "Cancelar",
  write_again: "Crear de nuevo",
  write_pending_cancelled: "Retiraste tu cambio.",
  write_pending_cancel_error: "No pudimos retirar tu cambio. Prueba de nuevo.",
  write_error_generic: "No pudimos guardar el cambio. Prueba de nuevo.",
  write_retry_error: "No pudimos completar la acción. Prueba de nuevo.",
  write_form_error_prefix: "Revisa el formulario.",
  entry_third_party_label: "Texto de la entrada",
  entry_last_update: (fecha: string) => `Última actualización: ${fecha}`,
  entry_edit: "Editar",
  entry_archive: "Archivar",
  entry_edited_by: editedBy,
  entry_edited_keeps: "Esta entrada sigue en uso aunque deshagas lo que anotó la IA. Para quitarla, archívala.",
  entry_edited_from_ai: editedFromAi,
  archive_done: "Archivada. La IA ya no la lee. En una conversación ya abierta puede seguir recordándola.",
  archive_undo: "Deshacer",
  archive_undone: "La entrada volvió a quedar en uso.",
  archive_undo_reauth: "No pudimos deshacer. La entrada quedó archivada.",
  archive_undo_window_closed: "Ya pasó el tiempo para deshacer. La entrada quedó archivada.",
  archive_undo_entries_limit: "No pudimos deshacer: tu memoria llegó al máximo de entradas.",
  archive_undo_invalid: "No pudimos deshacer: el texto ya no cumple las reglas actuales.",
  archive_undo_topic_exists: "No pudimos deshacer: alguien ya usó ese título en otra entrada. Esta quedó archivada.",
  archive_gone: "Esta entrada ya no está en uso. Actualizamos la lista.",
  proposal_topic_exists_card: (titulo: string, m: Mark = plainMark) => `Este cambio ya no se puede aplicar: ahora hay otra entrada con el título «${m(titulo)}». Descártalo.`,
  proposal_topic_exists_confirm: (persona: string, m: Mark = plainMark) =>
    `Ya hay otra entrada con ese título, así que no se puede confirmar. Descarta esta propuesta y pídele a ${m(persona)} que la envíe con otro título.`,
  owner_switch_title: "Quién confirma",
  owner_switch_label: "Solo el dueño confirma la memoria",
  owner_switch_help: "Si lo activas, los miembros no pueden confirmar las propuestas. Si lo apagas, cualquier miembro puede confirmarlas.",
  owner_switch_saving: "Guardando…",
  owner_switch_on: "Ahora solo tú confirmas la memoria.",
  owner_switch_off: "Ahora cualquier miembro puede confirmar la memoria.",
  owner_switch_error: "No pudimos guardar el cambio. Prueba de nuevo.",
  owner_only: (entidad: Entidad) => `Solo el dueño de tu ${entidad} puede cambiar esto.`,
  reauth_title: "Confirma que eres tú",
  reauth_body: "Para deshacer lo que anotó esta IA, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar el botón.",
  reauth_body_confirm: "Antes de confirmar esta propuesta, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar Confirmar.",
  reauth_body_save: "Antes de guardar, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar Guardar.",
  reauth_newtab_save: "Se abrirá en otra pestaña. Cuando confirmes, vuelve aquí y pulsa Guardar.",
  reauth_newtab_confirm: "Se abrirá en otra pestaña. Cuando confirmes, vuelve aquí y pulsa Confirmar.",
  reauth_body_switch: "Para cambiar quién confirma, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar el botón.",
  reauth_body_connect: "Para cambiar quién puede conectar IA, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar el botón.",
  reauth_action: "Confirmar que soy yo",
  reauth_login_intro: "Para seguir, confirma que eres tú con un enlace a tu correo.",
  reauth_login_back: "Volver",
  reauth_login_link_used: "Ese enlace ya no sirve: venció o ya se usó. Si ya lo abriste, vuelve a la pestaña donde lo dejaste y pulsa el botón de nuevo. Si te vuelve a pedir que confirmes, pide un enlace nuevo aquí.",
  reauth_login_email_hint: "El enlace llegará al correo con el que entraste.",
  reauth_login_submit: "Enviarme el enlace",
  reauth_login_error: "No pudimos enviar el enlace. Prueba de nuevo en un momento.",
  reauth_login_rate_limited: "Recibimos muchas solicitudes de acceso desde esta conexión. Espera un rato, hasta una hora, y vuelve a intentarlo.",
  reauth_login_sent: (correo: string) =>
    `Te enviamos un enlace a ${correo}. Ábrelo en este navegador y después pulsa de nuevo el botón donde lo dejaste.`,
  hash_mismatch: "La propuesta cambió mientras la mirabas. Revísala de nuevo antes de confirmar.",
  not_pending: "Otra persona ya confirmó o descartó esta propuesta.",
  proposal_not_found: "Esta propuesta ya no existe. Actualizamos la lista.",
  stale: (ctx: PideContext) => `La entrada cambió después de esta propuesta. Descártala. ${pideProponer(ctx)}`,
  stale_person: "La entrada cambió o se archivó después de esta propuesta. Descártala.",
  topic_conflict: (ctx: PideContext) => `Ya hay una entrada en uso sobre este tema. Descarta esta propuesta. ${pideCambiar(ctx)}`,
  proposer_left: (ctx: PideContext) =>
    `La persona que hizo esta propuesta ya no está en tu ${ctx.entidad}, así que no se puede confirmar. Descártala. ${pideProponer(ctx)}`,
  proposal_tampered: (ctx: PideContext) => `Esta propuesta no se puede confirmar porque no coincide con lo que se guardó. Descártala. ${pideProponer(ctx)}`,
  entries_limit: (ctx: PideContext) => `La memoria de tu ${ctx.entidad} llegó al máximo de entradas. ${pideArchivar(ctx)} y vuelve a confirmar.`,
  chars_limit: (ctx: PideContext) => `Con esta entrada, la memoria de tu ${ctx.entidad} superaría el espacio disponible. ${pideAcortar(ctx)}.`,
  proposal_expired: (ctx: PideContext) => `Esta propuesta venció sin confirmarse. ${pideProponer(ctx)}`,
  high_level_required: (entidad: Entidad) => `Esta propuesta solo la puede confirmar el dueño de tu ${entidad}.`,
  rate_limited: "Hiciste demasiados cambios seguidos. Prueba de nuevo en un rato.",
  read_limit: "Hubo muchas consultas a la memoria en la última hora. Prueba de nuevo en un rato.",
  memory_paused: "La memoria está en pausa por ahora.",
  memory_load_error: "No pudimos cargar la memoria. Prueba de nuevo.",
  retry: "Reintentar",
  generic_action_error: "No pudimos completar la acción. Recarga la página y prueba de nuevo.",
  ai_connections_title: "Conexiones de IA",
  ai_connections_intro: (organizacion: string) =>
    `Las IA que conectaste a ${organizacion}. Pueden leer sus métricas y su memoria, y proponer entradas que tu equipo confirma.`,
  ai_connections_intro_fund: (organizacion: string) =>
    `Las IA que conectaste a ${organizacion}. Pueden leer las métricas que te comparten tus startups y la memoria del fondo, y proponer entradas que tu equipo confirma.`,
  ai_connections_scope: "Solo ves las IA que conectaste tú. Cada persona desconecta las suyas.",
  ai_connections_empty: (organizacion: string) => `No tienes ninguna IA conectada a ${organizacion}.`,
  ai_connections_empty_help: (entidad: Entidad) => `Si tu IA dejó de funcionar, puede que su conexión haya vencido o que hayan cambiado tus permisos en tu ${entidad}.`,
  ai_connect_address_label: (direccion: string) => `Dirección para tu IA: ${direccion}`,
  ai_connect_copy: "Copiar dirección",
  ai_connect_copied: "Dirección copiada.",
  ai_connect_copy_error: "No pudimos copiar la dirección. Selecciónala y cópiala a mano.",
  ai_connect_open_client: (clienteRegistrado: string) => `Abrir ${clienteRegistrado}`,
  ai_connect_title: "Conectar una IA",
  ai_connections_list_label: "Tus conexiones",
  ai_connect_steps_title: (clienteRegistrado: string) => `Cómo agregarla en ${clienteRegistrado}`,
  ai_connect_address_error: "No pudimos mostrar la dirección para conectar tu IA. Escríbenos a team@cloudvalley.vc.",
  ai_connect_how: "Copia esta dirección y agrégala como conector en tu IA.",
  ai_connect_no_clients: "Agrega esta dirección como conector en tu IA. Si no sabes cómo hacerlo en la tuya, escríbenos a team@cloudvalley.vc.",
  ai_connect_paused: "Usar una IA conectada está en pausa por ahora. Tus conexiones siguen guardadas, pero no funcionan mientras dure la pausa.",
  ai_connect_no_plan: "Tu plan actual no incluye usar una IA conectada. Tus conexiones siguen guardadas, pero no funcionan hasta que tu plan lo incluya.",
  ai_connect_no_plan_owner: "Si te interesa, escríbenos.",
  ai_connect_no_plan_member: "El plan lo gestiona el dueño de tu startup. Si te interesa, coméntaselo.",
  ai_connect_no_plan_see_plan: "Puedes ver qué incluye cada plan en Tu plan.",
  ai_connect_org_disabled: (entidad: Entidad) => `Conectar una IA todavía no está habilitado para tu ${entidad}. Si te interesa, escríbenos a team@cloudvalley.vc.`,
  ai_connect_owners_only: (entidad: Entidad) =>
    `En tu ${entidad}, solo los dueños pueden conectar una IA. Si quieres conectar la tuya, pídele a un dueño que lo permita para todas las personas.`,
  ai_who_can_connect_title: "Quién puede conectar una IA",
  ai_who_can_connect_all: (organizacion: string) => `Todas las personas de ${organizacion}`,
  ai_who_can_connect_owners: "Solo los dueños",
  ai_who_can_connect_help: "Cada persona conecta su propia IA con su cuenta.",
  ai_owners_only_confirm_title: "Permitir conectar una IA solo a los dueños",
  ai_owners_only_confirm_body: (organizacion: string) =>
    `Las IA que ya conectaron los miembros de ${organizacion} no se borran, pero dejan de funcionar en 15 minutos como máximo. Las de los dueños siguen igual. Si después vuelves a permitirlo para todas las personas, es posible que cada miembro tenga que volver a conectar la suya.`,
  ai_owners_only_confirm_action: "Permitir solo a los dueños",
  ai_who_can_connect_saving: "Guardando…",
  ai_disconnecting: "Desconectando…",
  ai_who_can_connect_saved: "Guardamos quién puede conectar una IA.",
  ai_who_can_connect_already: "Ya estaba así: otra persona dueña lo cambió hace poco.",
  ai_owners_only_effect: (organizacion: string) =>
    `Con esta regla, las IA que conectaron los miembros de ${organizacion} no funcionan. Si eliges Todas las personas, puede que cada miembro tenga que volver a conectar la suya.`,
  ai_connect_owners_unknown: (entidad: Entidad) =>
    `No pudimos confirmar si tu ${entidad} permite conectar una IA a todas las personas. Si al conectar te lo rechaza, pídele a un dueño que lo permita.`,
  ai_who_can_connect_error: "No pudimos guardar el cambio. Prueba de nuevo.",
  ai_who_can_connect_unknown: "No pudimos leer quién puede conectar una IA. Prueba de nuevo en unos minutos.",
  ai_connections_load_error: "No pudimos cargar tus conexiones de IA. Prueba de nuevo.",
  ai_connection_client: (clienteDeclarado: string) => (clienteDeclarado.trim() ? `Una IA que se identifica como ${cliente(clienteDeclarado)}` : "Una IA sin nombre"),
  ai_connection_status: "Conectada",
  ai_connection_status_paused: "En pausa",
  ai_connection_status_paused_plan: "En pausa por el plan",
  ai_connection_created: (fechaHora: string) => `Conectada el ${fechaHora}`,
  ai_connection_last_use: (fecha: string | null) => (fecha ? `Último uso: ${fecha}` : "Todavía no la usaste"),
  ai_connection_expires: (fecha: string) => `Vence el ${fecha}`,
  ai_disconnect_button: "Desconectar",
  ai_disconnect_title: (clienteDeclarado: string) =>
    clienteDeclarado.trim() ? `Desconectar la IA que se identifica como ${cliente(clienteDeclarado)}` : "Desconectar una IA sin nombre",
  ai_disconnect_body: (organizacion: string) =>
    `Esta IA dejará de poder leer las métricas y la memoria de ${organizacion} y de proponer entradas, desde ahora. Si la estás usando en un chat, también se corta ahí. Quitarla dentro de tu IA no la desconecta de CloudValley. Lo que ya se confirmó en la memoria se conserva.`,
  ai_disconnect_action: "Desconectar",
  ai_disconnected: "Desconectamos esta IA.",
  ai_not_in_list: "Esta IA ya no figura entre tus conexiones. Actualizamos la lista.",
  ai_disconnect_error: "No pudimos desconectar esta IA. Prueba de nuevo.",
} as const;

export type MemoriaTextKey = keyof typeof memoriaText;
