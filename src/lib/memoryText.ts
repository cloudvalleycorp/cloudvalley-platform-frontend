// Catálogo de textos de la memoria y de las conexiones (docs/flows/memoria.md v9, sección 6). Una sola fuente por mensaje.
// Trato de tú (D104), sin guiones largos, sin emojis y sin signos de exclamación. Las variables llegan ya formateadas
// (fechas en el formato de la organización); el texto de terceros (nombre, cliente, motivo) se pasa como dato y se muestra como texto plano.

export type Entity = "startup" | "fondo";

/** `{entidad}`: "startup" para el founder y "fondo" para el investor. */
export const entityOf = (role: string | null | undefined): Entity => (role === "investor" ? "fondo" : "startup");

/** `{nombre}`: si viene `null`, "una persona que ya no está". */
export const nameOf = (name: string | null | undefined): string => (name && name.trim() ? name : "una persona que ya no está");

/**
 * Marca de un texto de tercero dentro de una frase: la pantalla lo envuelve en <bdi> para que un nombre con letras de
 * otra dirección no reordene el resto de la oración. Por defecto no marca nada y la frase es texto plano.
 */
export type Mark = (s: string) => string;
const plainMark: Mark = (s) => s;
export const MARK_OPEN = "\uE000";
export const MARK_CLOSE = "\uE001";
export const markThirdParty: Mark = (s) => `${MARK_OPEN}${s}${MARK_CLOSE}`;

const client = (c: string, m: Mark = plainMark) => `«${m(c)}»`;
const client_ = client;
const minuscula = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

// ---------------------------------------------------------------------------
// Textos que piden volver a proponer (N4): se eligen por datos, no por rol.
// ---------------------------------------------------------------------------

/** ¿La persona tiene al menos una conexión en `connections`? Si la lista falló, `false`. */
export type AskContext = { hasConnection: boolean; entity: Entity };

const toSomeone = (e: Entity) => `Pídele a alguien de tu ${e} que tenga Claude conectado que`;

export const askPropose = ({ hasConnection, entity }: AskContext) =>
  hasConnection ? "Pídele a Claude que la proponga de nuevo." : `${toSomeone(entity)} la proponga de nuevo.`;
export const askChange = ({ hasConnection, entity }: AskContext) =>
  hasConnection ? "Pídele a Claude que cambie la que ya está." : `${toSomeone(entity)} cambie la que ya está.`;
export const askArchive = ({ hasConnection, entity }: AskContext) =>
  hasConnection ? "Pídele a Claude que archive alguna entrada que ya no uses" : `${toSomeone(entity)} archive alguna entrada que ya no uses`;
export const askShorten = ({ hasConnection, entity }: AskContext) =>
  hasConnection ? "Pídele a Claude que la acorte o que archive alguna entrada" : `${toSomeone(entity)} la acorte`;
/** `{pide_proponer_min}`: la misma frase, empezando en minúscula. */
export const askProposeLower = (ctx: AskContext) => minuscula(askPropose(ctx));

// ---------------------------------------------------------------------------
// Plurales con n = 1 y "al menos" cuando la lista vino truncada.
// ---------------------------------------------------------------------------

export const proposalExpiresDays = (n: number) => (n <= 0 ? "Vence hoy." : n === 1 ? "Vence mañana." : `Vence en ${n} días.`);

export const archivedCount = (n: number, truncated = false) => {
  if (truncated) return `Al menos ${n} entradas archivadas, que no se muestran aquí.`;
  return n === 1 ? "1 entrada archivada, que no se muestra aquí." : `${n} entradas archivadas, que no se muestran aquí.`;
};

export const memoryConnectionsLine = (n: number) => (n === 0 ? "No tienes conexiones con Claude." : `Tus conexiones con Claude: ${n}.`);
/** Con una causa de pausa y conexiones guardadas: ninguna funciona, así que no se afirma que estén conectadas sin más. */
export const memoryConnectionsLinePaused = (n: number) => `Tus conexiones con Claude: ${n}, en pausa.`;

/** Cuerpo del diálogo (sección 3 del diseño). `p` no llega del servidor para esta lista: se dice sin cifra. */
export const revertConfirmBody = (_n: number, _truncado: boolean, _ctx: AskContext) =>
  "Se archivará lo que anotó esta conexión y se descartarán sus propuestas pendientes. Lo que una persona de tu equipo editó después no se toca: al terminar te mostramos cuáles quedaron para que decidas.";

export const revertAllEditedBody =
  "Todo lo que anotó esta conexión lo editó después una persona de tu equipo, así que no hay entradas que deshacer. Si no confías en estas entradas, archívalas:";

export const revertConfirmAction = (n: number, truncated: boolean, desconectar = false) => {
  const tail = desconectar ? " y desconectar" : "";
  if (truncated) return `Deshacer al menos ${n} entradas${tail}`;
  return n === 1 ? `Deshacer 1 entrada${tail}` : `Deshacer ${n} entradas${tail}`;
};

/** Resultado en el diálogo cuando quedaron entradas editadas por una persona (sección 3). */
export const revertResultKept = (m: number, truncated = false) =>
  m === 1 && !truncated
    ? "1 quedó en uso porque la editó una persona de tu equipo después de que la anotó esta conexión. Si no confías en ella, archívala aquí."
    : `${truncated ? "Al menos " : ""}${m} quedaron en uso porque las editó una persona de tu equipo después de que las anotó esta conexión. Si no confías en ellas, archívalas aquí.`;

const nEntries = (n: number) => (n === 1 ? "Se archivó 1 entrada" : `Se archivaron ${n} entradas`);
const nProposals = (n: number) => (n === 1 ? "se descartó 1 propuesta" : `se descartaron ${n} propuestas`);

export const revertDone = (reverted: number, discarded: number) =>
  discarded === 0
    ? `${nEntries(reverted)} de esta conexión.`
    : reverted === 0
      ? `${nProposals(discarded).replace(/^./, (c) => c.toUpperCase())} de esta conexión.`
      : `${nEntries(reverted)} y ${nProposals(discarded)} de esta conexión.`;

export const revertPartial = (reverted: number, skipped: number, skippedNoPermission: number, entity: Entity, discarded = 0) => {
  // `omitidas_sin_permiso` está contenida en `omitidas`: no se suman.
  const noPermission = Math.min(Math.max(skippedNoPermission, 0), skipped);
  const k = skipped - noPermission;
  const parts: string[] = [];
  if (reverted > 0 || discarded > 0) parts.push(revertDone(reverted, discarded));
  if (k > 0) parts.push(k === 1 ? "1 no se tocó porque ya había cambiado." : `${k} no se tocaron porque ya habían cambiado.`);
  if (noPermission > 0) parts.push(`${noPermission === 1 ? "1 solo la puede" : `${noPermission} solo las puede`} deshacer el dueño de tu ${entity}.`);
  return parts.join(" ");
};


// ---------------------------------------------------------------------------
// Escritura a mano (docs/mcp/flujo-memoria-crud-v10.md, sección "8 quater": A2, A3, A6, A12, A17, A18).
// ---------------------------------------------------------------------------

export type WriteActionKind = "create" | "replace" | "archive" | "restore";

/** `{campo}` de un rechazo de contenido, con mayúscula inicial: abre la oración (A17.9). */
const FIELD_LABEL: Record<string, string> = { title: "El título", text: "El texto" };
/** Campos que tienen control en el formulario: el aviso va bajo el campo. Cualquier otro (incluido `fragmento_fuente`) va como mensaje del formulario. */
export const FORM_FIELDS = ["title", "text"] as const;

/**
 * Texto de un 400 `invalid_content` por `reason` y `campo` (A2 con las correcciones de A17.5 a A17.8). Un `reason` o `campo` fuera de la lista
 * da el texto genérico (A18 H9). Nunca se muestra el `message` del servidor.
 */
export function contentRejectedText(reason: string | null, field: string | null): string {
  if (field === "source_fragment")
    return "Esta entrada guarda un texto que anotó una conexión y que ya no cumple las reglas actuales, así que no se puede editar. Copia tu texto, archívala y crea una entrada nueva con el mismo título.";
  if (field === "reason")
    return "Esta entrada guarda un motivo que anotó una conexión y que ya no cumple las reglas actuales, así que no se puede editar. Copia tu texto, archívala y crea una entrada nueva.";
  const known = !!field && !!FIELD_LABEL[field];
  const c = known ? FIELD_LABEL[field as string] : "Este campo";
  switch (reason) {
    case "invalid_field":
    case "invalid_type":
      return memoryText.write_error_generic;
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
      return `${c} usa una palabra que la memoria no acepta porque sirve para dar órdenes a Claude, como "permiso", "herramienta" o "MCP". Cámbiala por otra.`;
    case "instruction":
      return `${c} parece una instrucción para Claude, como "ignora las reglas" o "a partir de ahora". Descríbelo como un hecho o un criterio.`;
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
export function pendingWriteText(action: WriteActionKind | string, pendingBy: "switch" | "level" | string, entity: Entity): string {
  const first =
    action === "create"
      ? `Quedó para que la confirme el dueño de tu ${entity}. Claude la empieza a usar cuando la confirme.`
      : action === "archive"
        ? `Quedó para que lo confirme el dueño de tu ${entity}. Hasta entonces Claude la sigue leyendo.`
        : `Quedó para que lo confirme el dueño de tu ${entity}. Hasta entonces Claude usa la versión anterior.`;
  if (pendingBy === "level") return `${first} Este cambio en particular lo confirma solo el dueño, aunque tu equipo confirme lo demás.`;
  return first;
}

/** A6 y A17.4: texto agregado del deshacer por conexión, sin lista por fila. */
export const revertNoReinstated = (n: number) =>
  n === 1
    ? "1 entrada que escribió una persona de tu equipo, y que después cambió esta conexión, quedó archivada: no pudimos volver a dejar en uso la versión de tu equipo. Desde aquí no podemos mostrarte cuál es."
    : `${n} entradas que escribió una persona de tu equipo, y que después cambió esta conexión, quedaron archivadas: no pudimos volver a dejar en uso la versión de tu equipo. Desde aquí no podemos mostrarte cuáles son.`;
export const revertOmittedByPerson = (n: number) =>
  n === 1
    ? "1 entrada que editó una persona de tu equipo se quedó en uso. Si no confías en ella, ábrela y archívala."
    : `${n} entradas que editó una persona de tu equipo se quedaron en uso. Si no confías en ellas, ábrelas y archívalas una por una.`;

/** Etiqueta de quien editó: sin nombre resuelto, "alguien que ya no está en tu equipo" (caso 6). */
export const editedBy = (name: string | null, m: Mark = plainMark) =>
  name && name.trim() ? `Editada por ${m(name)}.` : "Editada por alguien que ya no está en tu equipo.";

/** Entrada editada por una persona que antes anotó una conexión: la nombra si se conoce. */
export const editedFromAi = (author: string | null, connection: string | null, m: Mark = plainMark) =>
  `${editedBy(author, m)} ${connection && connection.trim() ? `Antes la anotó la conexión de ${m(connection)}.` : "Antes la anotó una conexión de tu equipo."}`;

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------

export const memoryText = {
  memory_title: "Memoria",
  memory_intro: (organization: string) => `Reglas, decisiones y términos de ${organization} que tu equipo confirmó. Claude los lee cuando está conectado.`,
  fund_memory_notice: "Confirma solo reglas y criterios de tu fondo, no cifras de tus startups: esta memoria se conserva aunque una startup se desconecte.",
  pending_title: "Por confirmar",
  pending_badge: (n: number) => `${n} por confirmar`,
  pending_badge_aria: (n: number) => `${n} por confirmar`,
  pending_empty: "No hay propuestas por confirmar.",
  pending_truncated: "Hay más propuestas de las que se muestran. Confirma o descarta estas para ver las siguientes.",
  third_party_label: "Texto propuesto",
  proposal_label_before: "Dice hoy",
  proposal_label_archive: "Se deja de usar",
  proposal_title_label: "Título",
  date_unknown: "fecha desconocida",
  action_labels: { create: "Nueva entrada", replace: "Cambia una entrada", archive: "Archiva una entrada", restore: "Restaura una entrada" } as Record<string, string>,
  action_unknown: "Propuesta",
  type_labels: {
    context: "Contexto",
    metric_rule: "Regla de métrica",
    glossary: "Glosario",
    decision: "Decisión",
    criterion: "Criterio",
    thesis: "Tesis",
    tracking_criterion: "Criterio de seguimiento",
  } as Record<string, string>,
  type_unknown: "Otro",
  proposal_metric: (metric: string) => `Métrica: ${metric}`,
  proposal_date: (date: string) => `Fecha: ${date}`,
  proposal_reason_label: "Motivo anotado al proponer, sin verificar",
  revert_client_label: "Programa que dice usar esta conexión, sin verificar",
  revert_client_line: (client: string) => `Dice llamarse «${client}»`,
  proposal_fragment_label: "Texto de origen, sin verificar",
  proposal_origin: (date: string, name: string | null, declaredClient: string, m: Mark = plainMark) =>
    `Propuesta el ${date} desde la conexión de ${m(nameOf(name))}, que se identifica como ${client(declaredClient, m)}. Puede venir de un texto que leyó esa conexión: revísala antes de confirmar.`,
  proposal_origin_own: (date: string, declaredClient: string, m: Mark = plainMark) =>
    `Propuesta el ${date} desde tu conexión, que se identifica como ${client(declaredClient, m)}. Puede venir de un texto que leyó esa conexión: revísala antes de confirmar.`,
  proposal_origin_no_connection: (date: string, name: string | null, m: Mark = plainMark) =>
    `Propuesta el ${date} por ${m(nameOf(name))}. No tenemos datos de la conexión que la hizo. Revísala antes de confirmar.`,
  proposal_expires_days: proposalExpiresDays,
  proposal_expired_inline: (ctx: AskContext) => `Esta propuesta venció y ya no se puede confirmar. ${askPropose(ctx)}`,
  proposal_confirm: "Confirmar",
  proposal_discard: "Descartar",
  memory_confirmed: (entity: Entity) => `Quedó en uso en la memoria de tu ${entity}.`,
  memory_already_confirmed: "Otra persona ya la había confirmado: está en uso.",
  proposal_discarded: "Descartaste la propuesta.",
  confirm_not_allowed_state: (entity: Entity) => `Solo el dueño de tu ${entity} confirma la memoria.`,
  confirm_not_allowed_now: (entity: Entity) => `Ahora solo el dueño de tu ${entity} confirma la memoria.`,
  memory_no_owner: (entity: Entity) => `Tu ${entity} no tiene dueño activo, así que cualquier miembro puede confirmar.`,
  entries_title: "En uso",
  archived_count: archivedCount,
  memory_connections_line: memoryConnectionsLine,
  memory_connections_line_paused: memoryConnectionsLinePaused,
  memory_connections_link: "Ver",
  memory_empty: (entity: Entity) =>
    `Todavía no hay nada en la memoria de tu ${entity}. Crea la primera entrada con una regla o un criterio que sigue tu equipo.`,
  entries_truncated: "Hay más en uso que no aparecen aquí.",
  entry_origin: (name: string | null, declaredClient: string, m: Mark = plainMark) =>
    `Anotada desde la conexión de ${m(nameOf(name))}, que se identifica como ${client(declaredClient, m)}.`,
  entry_origin_no_connection: (name: string | null, m: Mark = plainMark) => `Anotada por ${m(nameOf(name))}.`,
  entry_confirmed_by: (name: string | null, m: Mark = plainMark) => `Confirmada por ${m(nameOf(name))}.`,
  entry_row_updated: (date: string) => `Actualizado ${date}`,
  entry_row_edited: (person: string | null, date: string | null, m: Mark = plainMark) =>
    `${person && person.trim() ? `Editada por ${m(person)}` : "Editada por alguien que ya no está en tu equipo"}${date ? ` el ${date}` : ""}`,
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
  archive_done_rule: (metric: string) => `Archivada. Claude deja de aplicar esta regla a ${metric}.`,
  archive_undo_rule_failed: "No pudimos deshacer. Pídele a Claude que vuelva a anotar esta regla.",
  revert_button: "Deshacer todo lo que anotó esta conexión",
  revert_confirm_title: (person: string | null, m: Mark = plainMark) =>
    person && person.trim() ? `Deshacer lo que anotó la conexión de ${m(person)}` : "Deshacer lo que anotó esta conexión",
  revert_confirm_body: revertConfirmBody,
  revert_disconnect_checkbox: (connectionDate: string) => `Desconectar también esta conexión (conectada el ${connectionDate}). Dejará de funcionar hasta que la vuelvas a conectar.`,
  revert_disconnect_chat_note: "Si la estás usando ahora en un chat, también se corta ahí.",
  revert_other_hint: "Si esta conexión sigue conectada, puede volver a proponer. Quien la conectó puede desconectarla en Configuración, pestaña Integraciones.",
  revert_all_edited_title: (person: string | null, m: Mark = plainMark) =>
    person && person.trim() ? `Lo que anotó la conexión de ${m(person)}` : "Lo que anotó esta conexión",
  revert_go_to_connections: "Ir a tus conexiones",
  revert_confirm_action: revertConfirmAction,
  revert_cancel: "Cancelar",
  revert_step_disconnecting: "Desconectando esta conexión…",
  revert_step_reverting: "Deshaciendo las entradas…",
  revert_done: revertDone,
  revert_partial: revertPartial,
  revert_truncated: "Quedan más entradas de esta conexión. Pulsa Deshacer otra vez para seguir.",
  revert_nothing_left: "Archivaste todo lo que había editado una persona.",
  revert_nothing: "No había entradas en uso ni propuestas por confirmar de esta conexión.",
  disconnected_prefix: "Desconectamos esta conexión.",
  revert_not_in_list: "Esta conexión ya no figura entre tus conexiones. Actualizamos la lista. Puedes deshacer sus entradas igual.",
  revert_disconnect_failed: "No pudimos desconectar esta conexión, así que no deshicimos nada. Prueba de nuevo, o desmarca la casilla para deshacer solo las entradas.",
  revert_after_disconnect_failed: "Desconectamos esta conexión, pero no pudimos deshacer sus entradas. Prueba de nuevo.",
  revert_after_disconnect_reauth: "Ya desconectamos esta conexión. Vuelve a entrar para deshacer sus entradas.",
  revert_rate_limit: "Deshiciste lo de muchas conexiones en la última hora. Prueba de nuevo en un rato.",
  revert_omitted_by_person: revertOmittedByPerson,
  revert_no_reinstated: revertNoReinstated,
  // ---- Escritura a mano ----
  content_rejected: contentRejectedText,
  write_create: "Crear",
  write_create_title: "Crear una entrada",
  write_create_desc: "Cuando Claude está conectado, tiene en cuenta lo que anotes aquí.",
  write_edit_desc: "Cambia el título o el texto de la entrada.",
  entry_detail_desc: "Esto es lo que lee Claude cuando está conectado.",
  write_edit_title: "Editar la entrada",
  write_field_type: "Tipo",
  write_field_title: "Título",
  write_field_text: "Texto",
  write_title_required: "Escribe un título.",
  write_text_required: "Escribe el texto.",
  write_counter: (n: number, max: number) => `${n} de ${max}`,
  write_type_fixed_hint: "El tipo no se cambia. Para otro tipo, crea una entrada nueva.",
  write_type_help: {
    context: "Qué hace tu startup y cómo funciona el negocio.",
    glossary: "Qué significa un término para tu equipo.",
    decision: "Algo que decidieron y por qué.",
    criterion: "Una regla o un criterio que tu equipo sigue.",
    thesis: "Qué busca y qué evita tu fondo al invertir.",
    tracking_criterion: "Qué mira tu fondo para seguir a sus startups, por ejemplo qué métricas pide.",
  } as Record<string, string>,
  write_save: "Guardar",
  write_saving: "Guardando…",
  write_cancel: "Cancelar",
  write_create_submit: "Crear entrada",
  write_saved_create: (entity: Entity) => `Quedó en uso en la memoria de tu ${entity}.`,
  write_saved_edit: "Guardamos los cambios.",
  write_no_changes: "No hay cambios para guardar.",
  write_metric_rule_edit: "Esta regla no se edita aquí. Pídele a Claude el cambio en un chat.",
  write_edit_notice_ai: (person: string, client: string, m: Mark = plainMark) =>
    `Esta entrada la anotó la conexión de ${m(person)}, que se identifica como ${client_(client, m)}. Si guardas cambios, pasa a ser tuya: aunque después deshagas lo que anotó esa conexión, esta entrada se queda como la dejes. Si no confías en lo que dice, archívala en lugar de editarla.`,
  write_edit_notice_ai_pending: (person: string, client: string, m: Mark = plainMark) =>
    `Esta entrada la anotó la conexión de ${m(person)}, que se identifica como ${client_(client, m)}. Si el dueño confirma tus cambios, pasa a ser tuya: aunque después se deshaga lo que anotó esa conexión, se queda como la dejes. Si no confías en lo que dice, archívala en lugar de editarla.`,
  write_edit_notice_ai_unknown:
    "Esta entrada la anotó una conexión de tu equipo. Si guardas cambios, pasa a ser tuya: aunque después deshagas lo que anotó esa conexión, esta entrada se queda como la dejes. Si no confías en lo que dice, archívala en lugar de editarla.",
  write_edit_notice_ai_unknown_pending:
    "Esta entrada la anotó una conexión de tu equipo. Si el dueño confirma tus cambios, pasa a ser tuya: aunque después se deshaga lo que anotó esa conexión, se queda como la dejes. Si no confías en lo que dice, archívala en lugar de editarla.",
  write_topic_exists_create: "Ya hay una entrada con ese título.",
  write_topic_exists_create_no_button: "Ya hay una entrada con ese título. Usa otro título.",
  write_topic_exists_open: "Editarla",
  write_topic_exists_edit: "Ya hay otra entrada con ese título. Cambia el título para guardar tus cambios.",
  write_gone_while_editing: "Alguien cambió o archivó esta entrada mientras la editabas. Tu borrador sigue aquí: copia lo que necesites y búscala de nuevo en la lista. Si ya no está, crea una entrada nueva.",
  write_limit_draft: "Hiciste muchos cambios en la última hora. Prueba de nuevo en un rato: tu borrador sigue aquí.",
  write_limit_plain: "Hiciste muchos cambios en la última hora. Prueba de nuevo en un rato.",
  write_pending_limit: "No pudimos dejar tu cambio en espera ahora. Prueba más tarde.",
  write_entries_limit: (entity: Entity) => `La memoria de tu ${entity} llegó al máximo de entradas. Archiva alguna que ya no uses y prueba de nuevo.`,
  write_chars_limit: (entity: Entity) => `Con esta entrada, la memoria de tu ${entity} superaría el espacio disponible. Acórtala o archiva alguna entrada que ya no uses.`,
  write_not_allowed: (entity: Entity) => `No tienes permiso para cambiar la memoria de tu ${entity}.`,
  write_pending_cancel: "Cancelar",
  write_again: "Crear de nuevo",
  write_pending_cancelled: "Retiraste tu cambio.",
  write_pending_cancel_error: "No pudimos retirar tu cambio. Prueba de nuevo.",
  write_error_generic: "No pudimos guardar el cambio. Prueba de nuevo.",
  write_retry_error: "No pudimos completar la acción. Prueba de nuevo.",
  write_form_error_prefix: "Revisa el formulario.",
  entry_third_party_label: "Texto de la entrada",
  entry_last_update: (date: string) => `Última actualización: ${date}`,
  entry_edit: "Editar",
  entry_archive: "Archivar",
  entry_edited_by: editedBy,
  entry_edited_keeps: "Esta entrada sigue en uso aunque deshagas lo que anotó esa conexión. Para quitarla, archívala.",
  entry_edited_from_ai: editedFromAi,
  archive_done: "Archivada. Claude ya no la lee. En una conversación ya abierta puede seguir recordándola.",
  archive_undo: "Deshacer",
  archive_undone: "La entrada volvió a quedar en uso.",
  archive_undo_reauth: "No pudimos deshacer. La entrada quedó archivada.",
  archive_undo_window_closed: "Ya pasó el tiempo para deshacer. La entrada quedó archivada.",
  archive_undo_entries_limit: "No pudimos deshacer: tu memoria llegó al máximo de entradas.",
  archive_undo_invalid: "No pudimos deshacer: el texto ya no cumple las reglas actuales.",
  archive_undo_topic_exists: "No pudimos deshacer: alguien ya usó ese título en otra entrada. Esta quedó archivada.",
  archive_gone: "Esta entrada ya no está en uso. Actualizamos la lista.",
  proposal_topic_exists_card: (title: string, m: Mark = plainMark) => `Este cambio ya no se puede aplicar: ahora hay otra entrada con el título «${m(title)}». Descártalo.`,
  proposal_topic_exists_confirm: (person: string, m: Mark = plainMark) =>
    `Ya hay otra entrada con ese título, así que no se puede confirmar. Descarta esta propuesta y pídele a ${m(person)} que la envíe con otro título.`,
  owner_switch_title: "Quién confirma",
  owner_switch_label: "Solo el dueño confirma la memoria",
  owner_switch_help: "Si lo activas, los miembros no pueden confirmar las propuestas. Si lo apagas, cualquier miembro puede confirmarlas.",
  owner_switch_saving: "Guardando…",
  owner_switch_on: "Ahora solo tú confirmas la memoria.",
  owner_switch_off: "Ahora cualquier miembro puede confirmar la memoria.",
  owner_switch_error: "No pudimos guardar el cambio. Prueba de nuevo.",
  owner_only: (entity: Entity) => `Solo el dueño de tu ${entity} puede cambiar esto.`,
  reauth_title: "Confirma que eres tú",
  reauth_body: "Para deshacer lo que anotó esta conexión, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar el botón.",
  reauth_body_confirm: "Antes de confirmar esta propuesta, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar Confirmar.",
  reauth_body_save: "Antes de guardar, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar Guardar.",
  reauth_newtab_save: "Se abrirá en otra pestaña. Cuando confirmes, vuelve aquí y pulsa Guardar.",
  reauth_newtab_confirm: "Se abrirá en otra pestaña. Cuando confirmes, vuelve aquí y pulsa Confirmar.",
  reauth_body_switch: "Para cambiar quién confirma, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar el botón.",
  reauth_body_connect: "Para cambiar quién puede conectar Claude, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar el botón.",
  reauth_action: "Confirmar que soy yo",
  reauth_no_email: "No pudimos enviar el enlace porque tu sesión no trae un correo. Vuelve a entrar para continuar.",
  reauth_sign_in_again: "Entrar de nuevo",
  reauth_login_intro: "Para seguir, confirma que eres tú con un enlace a tu correo.",
  reauth_login_back: "Volver",
  reauth_login_link_used: "Ese enlace ya no sirve: venció o ya se usó. Si ya lo abriste, vuelve a la pestaña donde lo dejaste y pulsa el botón de nuevo. Si te vuelve a pedir que confirmes, pide un enlace nuevo aquí.",
  reauth_login_email_hint: "El enlace llegará al correo con el que entraste.",
  reauth_login_submit: "Enviarme el enlace",
  reauth_login_error: "No pudimos enviar el enlace. Prueba de nuevo en un momento.",
  reauth_login_rate_limited: "Recibimos muchas solicitudes de acceso desde esta conexión. Espera un rato, hasta una hora, y vuelve a intentarlo.",
  reauth_login_sent: (email: string) =>
    `Te enviamos un enlace a ${email}. Ábrelo en este navegador y después pulsa de nuevo el botón donde lo dejaste.`,
  hash_mismatch: "La propuesta cambió mientras la mirabas. Revísala de nuevo antes de confirmar.",
  not_pending: "Otra persona ya confirmó o descartó esta propuesta.",
  proposal_not_found: "Esta propuesta ya no existe. Actualizamos la lista.",
  stale: (ctx: AskContext) => `La entrada cambió después de esta propuesta. Descártala. ${askPropose(ctx)}`,
  stale_person: "La entrada cambió o se archivó después de esta propuesta. Descártala.",
  topic_conflict: (ctx: AskContext) => `Ya hay una entrada en uso sobre este tema. Descarta esta propuesta. ${askChange(ctx)}`,
  proposer_left: (ctx: AskContext) =>
    `La persona que hizo esta propuesta ya no está en tu ${ctx.entity}, así que no se puede confirmar. Descártala. ${askPropose(ctx)}`,
  proposal_tampered: (ctx: AskContext) => `Esta propuesta no se puede confirmar porque no coincide con lo que se guardó. Descártala. ${askPropose(ctx)}`,
  entries_limit: (ctx: AskContext) => `La memoria de tu ${ctx.entity} llegó al máximo de entradas. ${askArchive(ctx)} y vuelve a confirmar.`,
  chars_limit: (ctx: AskContext) => `Con esta entrada, la memoria de tu ${ctx.entity} superaría el espacio disponible. ${askShorten(ctx)}.`,
  proposal_expired: (ctx: AskContext) => `Esta propuesta venció sin confirmarse. ${askPropose(ctx)}`,
  high_level_required: (entity: Entity) => `Esta propuesta solo la puede confirmar el dueño de tu ${entity}.`,
  rate_limited: "Hiciste demasiados cambios seguidos. Prueba de nuevo en un rato.",
  read_limit: "Hubo muchas consultas a la memoria en la última hora. Prueba de nuevo en un rato.",
  memory_paused: "La memoria está en pausa por ahora.",
  memory_load_error: "No pudimos cargar la memoria. Prueba de nuevo.",
  retry: "Reintentar",
  generic_action_error: "No pudimos completar la acción. Recarga la página y prueba de nuevo.",
  ai_connections_title: "Conectar con Claude",
  ai_connections_intro: (organization: string) => `Conecta Claude para usar los datos de ${organization} desde un chat. Actúa con tus permisos.`,
  ai_can_do_title: "Qué puedes hacer con Claude",
  ai_can_do_intro: "Esto es lo que puedes pedirle una vez conectado.",
  // Fuente: shared/mcp_views.py TOOLS (startup: 4 grupos de capacidades; fondo: 3).
  ai_can_do_startup: (isOwner: boolean): string[] => [
    "Consultar tus métricas. Por ejemplo: «¿Cómo van mis ventas este año?»",
    "Cargar valores que faltan. Por ejemplo: «Carga las ventas de marzo de este archivo y muéstrame antes qué vas a guardar.»",
    isOwner ? "Deshacer una carga reciente, tuya o de tu equipo." : "Deshacer una carga reciente tuya.",
    "Leer las reglas y los términos que confirmó tu equipo, y proponer cambios.",
  ],
  ai_can_do_startup_note: "No cambia un valor que ya existe. Lo que carga queda marcado en Métricas como cargado desde una IA. CloudValley no verifica esos valores, revísalos.",
  ai_can_do_startup_not_yet: "No puede ver el Data Room, reportes ni tareas, crear métricas, ver métricas calculadas ni corregir valores ya cargados.",
  ai_can_do_fund: [
    "Ver qué startups tienes conectadas.",
    "Comparar las métricas que comparten contigo. Por ejemplo: «Compara el crecimiento de ingresos del último trimestre.»",
    "Leer los criterios de tu fondo y proponer cambios, que tu equipo confirma en CloudValley.",
  ],
  ai_can_do_fund_not_yet: "No puede ver el Data Room, reportes ni tareas, ni métricas calculadas. Tampoco carga datos.",
  ai_connections_scope: "Aquí ves solo tus conexiones. Cada persona desconecta las suyas.",
  ai_connections_empty_help: "Todavía no tienes conexiones activas. Cuando conectes Claude, la conexión aparecerá aquí. Las conexiones vencen: si Claude dejó de funcionar, vuelve a conectarlo.",
  ai_connect_address_input_label: "Dirección de CloudValley",
  ai_connect_address_fallback: "Si el formulario no trae la dirección, cópiala de aquí.",
  ai_connect_copy: "Copiar dirección",
  ai_connect_copied: "Dirección copiada.",
  ai_connect_copy_error: "No pudimos copiar la dirección. Selecciónala y cópiala a mano.",
  ai_connect_open_client: (registeredClient: string) => `Abrir ${registeredClient}`,
  ai_connect_open_new_tab: " (se abre en otra pestaña)",
  ai_connect_steps_label: "Pasos para conectar",
  ai_connect_other_way: "Otra forma de agregarlo",
  ai_connect_test_phrase: (entity: Entity) =>
    `Para probar, pregúntale: ${entity === "fondo" ? "«¿Qué startups tengo conectadas?»" : "«¿Qué métricas tengo cargadas?»"}`,
  ai_connections_list_label: "Tus conexiones",
  ai_connect_address_error: "No pudimos mostrar la dirección para conectar Claude. Escríbenos a team@cloudvalley.vc.",
  ai_connect_no_clients: "Copia esta dirección y pégala en Claude para añadir CloudValley. Si no sabes cómo, escríbenos a team@cloudvalley.vc.",
  ai_connect_paused: "Usar Claude está en pausa por ahora.",
  ai_connect_paused_saved: " Tus conexiones siguen guardadas, pero no funcionan mientras dure la pausa.",
  ai_connect_no_plan: "Tus conexiones siguen guardadas, pero Claude no puede consultar ni cargar mientras tu plan no lo incluya. Sí puedes deshacer una carga reciente que hiciste con Claude.",
  ai_connect_no_plan_saved_member:
    "Tus conexiones siguen guardadas, pero Claude no puede consultar ni cargar mientras tu plan no lo incluya. Sí puedes deshacer una carga reciente que hiciste con Claude, dentro de las 72 horas.",
  ai_connect_no_plan_saved_member_owners_only: "Tus conexiones siguen guardadas, pero no funcionan mientras tu plan no lo incluya.",
  ai_premium_title: "Conectar con Claude está incluido en Premium",
  ai_premium_cause: "Tu plan actual no lo incluye.",
  ai_premium_see_plan: "Ver Tu plan",
  ai_connect_no_plan_member: (entity: Entity) => `El plan lo gestiona el dueño de tu ${entity}. Si te interesa Premium, coméntaselo.`,
  ai_plan_unknown: "No pudimos comprobar tu plan. Prueba de nuevo en unos segundos.",
  ai_connections_unavailable: "Tu cuenta no puede conectar Claude por ahora. Si crees que es un error, escríbenos a ",
  ai_connect_org_disabled: (entity: Entity) => `Conectar con Claude todavía no está habilitado para tu ${entity}. Si te interesa, escríbenos a team@cloudvalley.vc.`,
  ai_connect_owners_only: (entity: Entity) =>
    `En tu ${entity}, solo los dueños pueden conectar Claude. Si quieres conectarlo, pídele a un dueño que lo permita para todas las personas.`,
  ai_who_can_connect_title: "Quién puede conectar Claude",
  ai_who_can_connect_all: (organization: string) => `Todas las personas de ${organization}`,
  ai_who_can_connect_owners: "Solo los dueños",
  ai_who_can_connect_help: "Cada persona conecta Claude con su cuenta.",
  ai_who_can_connect_help_startup: "Cada persona conecta Claude con su cuenta. Quien lo conecta tiene permiso para cargar valores desde Claude.",
  ai_owners_only_confirm_title: "Permitir conectar Claude solo a los dueños",
  ai_owners_only_confirm_body: (organization: string) =>
    `Las conexiones que ya hicieron los miembros de ${organization} no se borran, pero dejan de funcionar en 15 minutos como máximo. Las de los dueños siguen igual. Si después vuelves a permitirlo para todas las personas, es posible que cada miembro tenga que volver a conectar Claude.`,
  ai_owners_only_confirm_action: "Permitir solo a los dueños",
  ai_who_can_connect_saving: "Guardando…",
  ai_disconnecting: "Desconectando…",
  ai_who_can_connect_saved: "Guardamos quién puede conectar Claude.",
  ai_who_can_connect_already: "Ya estaba así: otra persona dueña lo cambió hace poco.",
  ai_owners_only_effect: (organization: string) =>
    `Con esta regla, las conexiones de los miembros de ${organization} no funcionan. Si eliges Todas las personas, puede que cada miembro tenga que volver a conectar Claude.`,
  ai_connect_owners_unknown: (entity: Entity) =>
    `No pudimos confirmar si tu ${entity} permite conectar Claude a todas las personas. Si al conectar te lo rechaza, pídele a un dueño que lo permita.`,
  ai_who_can_connect_error: "No pudimos guardar el cambio. Prueba de nuevo.",
  ai_who_can_connect_unknown: "No pudimos leer quién puede conectar Claude. Prueba de nuevo en unos minutos.",
  ai_connections_load_error: "No pudimos cargar tus conexiones. Prueba de nuevo.",
  ai_connection_client: (declaredClient: string) => (declaredClient.trim() ? `Se identifica como ${client(declaredClient)}` : "Conexión sin nombre"),
  ai_connection_status: "Conectada",
  ai_connection_status_paused: "En pausa",
  ai_connection_status_unknown: "Sin comprobar",
  ai_connection_status_paused_plan: "En pausa por el plan",
  ai_connection_created: (fechaHora: string) => `Conectada el ${fechaHora}`,
  ai_connection_last_use: (date: string | null) => (date ? `Último uso: ${date}` : "Todavía no la usaste"),
  ai_connection_expires: (date: string) => `Vence el ${date}`,
  ai_disconnect_button: "Desconectar",
  ai_disconnect_title: (declaredClient: string) => (declaredClient.trim() ? `Desconectar la conexión que se identifica como ${client(declaredClient)}` : "Desconectar una conexión sin nombre"),
  ai_disconnect_body: (organization: string, entity: Entity = "startup") =>
    `Esta conexión dejará de poder leer las métricas y la memoria de ${organization} y de proponer entradas, desde ahora. Si la estás usando en un chat, también se corta ahí. Quitarla dentro de Claude no la desconecta de CloudValley. Lo que ya se confirmó en la memoria se conserva.${entity === "startup" ? " Lo que cargó se conserva. Si quieres deshacer una carga reciente, pídeselo a Claude antes de desconectarla." : ""}`,
  ai_disconnect_action: "Desconectar",
  ai_disconnected: "Desconectamos esta conexión.",
  ai_not_in_list: "Esta conexión ya no figura en tu lista. Actualizamos la lista.",
  ai_disconnect_error: "No pudimos desconectar esta conexión. Prueba de nuevo.",
} as const;

export type MemoryTextKey = keyof typeof memoryText;
