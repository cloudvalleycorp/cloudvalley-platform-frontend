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

export const revertConfirmBody = (n: number, truncado: boolean, ctx: PideContext) => {
  const pide = pideProponerMin(ctx);
  if (truncado)
    return `Al menos ${n} entradas que anotó esta IA dejan de usarse y vuelve a quedar en uso lo que cada una había reemplazado. También se descartan sus propuestas por confirmar. No podrás verlas ni recuperarlas desde aquí: si necesitas una de nuevo, ${pide}`;
  if (n === 1)
    return `La entrada que anotó esta IA deja de usarse y vuelve a quedar en uso lo que había reemplazado. También se descartan sus propuestas por confirmar. No podrás verla ni recuperarla desde aquí: si la necesitas de nuevo, ${pide}`;
  return `Las ${n} entradas que anotó esta IA dejan de usarse y vuelve a quedar en uso lo que cada una había reemplazado. También se descartan sus propuestas por confirmar. No podrás verlas ni recuperarlas desde aquí: si necesitas una de nuevo, ${pide}`;
};

export const revertConfirmAction = (n: number, truncado: boolean, desconectar = false) => {
  const tail = desconectar ? " y desconectar" : "";
  if (truncado) return `Deshacer al menos ${n} entradas${tail}`;
  return n === 1 ? `Deshacer 1 entrada${tail}` : `Deshacer ${n} entradas${tail}`;
};

export const revertDone = (revertidas: number, descartadas: number) =>
  descartadas === 0
    ? `Se archivaron ${revertidas} entradas de esta IA.`
    : `Se archivaron ${revertidas} entradas y se descartaron ${descartadas} propuestas de esta IA.`;

export const revertPartial = (revertidas: number, omitidas: number, omitidasSinPermiso: number, entidad: Entidad) => {
  const base = `Se archivaron ${revertidas} entradas. ${omitidas} no se tocaron porque ya habían cambiado o necesitan un permiso más alto.`;
  return omitidasSinPermiso > 0 ? `${base} ${omitidasSinPermiso} solo las puede deshacer el dueño de tu ${entidad}.` : base;
};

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
  proposal_reason_label: "Motivo según la IA, sin verificar",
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
    `Todavía no hay nada en la memoria de tu ${entidad}. Cuando una IA conectada por tu equipo proponga una regla o un criterio, aparecerá aquí para que la confirmes.`,
  entries_truncated: "Hay más en uso que no aparecen aquí.",
  entry_origin: (nombre: string | null, clienteDeclarado: string, m: Mark = plainMark) =>
    `Anotada desde la IA de ${m(nombreDe(nombre))}, que se identifica como ${cliente(clienteDeclarado, m)}.`,
  entry_origin_no_connection: (nombre: string | null, m: Mark = plainMark) => `Anotada por ${m(nombreDe(nombre))}.`,
  entry_confirmed_by: (nombre: string | null, m: Mark = plainMark) => `Confirmada por ${m(nombreDe(nombre))}.`,
  entry_version: (version: number) => `Versión ${version}`,
  revert_button: "Deshacer todo lo de esta conexión de IA",
  revert_confirm_title: (nombre: string | null, m: Mark = plainMark) => `Deshacer lo que anotó la IA de ${m(nombreDe(nombre))}`,
  revert_confirm_body: revertConfirmBody,
  revert_disconnect_checkbox: (fechaConexion: string) => `Desconectar también esta IA (conectada el ${fechaConexion}). Dejará de funcionar hasta que la vuelvas a conectar.`,
  revert_disconnect_chat_note: "Si la estás usando ahora en un chat, también se corta ahí.",
  revert_other_hint: (nombre: string | null, m: Mark = plainMark) =>
    `Si esta IA sigue conectada, puede volver a proponer. Solo ${m(nombreDe(nombre))}, que la conectó, puede desconectarla.`,
  revert_go_to_connections: "Ir a Conexiones de IA",
  revert_other_gone_hint: (entidad: Entidad) => `Esta IA era de una persona que ya no está en tu ${entidad}: ya no puede proponer.`,
  revert_confirm_action: revertConfirmAction,
  revert_cancel: "Cancelar",
  revert_step_disconnecting: "Desconectando esta IA…",
  revert_step_reverting: "Deshaciendo las entradas…",
  revert_done: revertDone,
  revert_partial: revertPartial,
  revert_truncated: "Quedan más entradas de esta IA. Pulsa Deshacer otra vez para seguir.",
  revert_nothing: "No había entradas en uso ni propuestas por confirmar de esta IA.",
  disconnected_prefix: "Desconectamos esta IA.",
  revert_not_in_list: "Esta IA ya no figura entre tus conexiones. Actualizamos la lista. Puedes deshacer sus entradas igual.",
  revert_disconnect_failed: "No pudimos desconectar esta IA, así que no deshicimos nada. Prueba de nuevo, o desmarca la casilla para deshacer solo las entradas.",
  revert_after_disconnect_failed: "Desconectamos esta IA, pero no pudimos deshacer sus entradas. Prueba de nuevo.",
  revert_after_disconnect_reauth: "Ya desconectamos esta IA. Vuelve a entrar para deshacer sus entradas.",
  revert_rate_limit: "Deshiciste muchas conexiones de IA en la última hora. Prueba de nuevo en un rato.",
  owner_switch_title: "Quién confirma",
  owner_switch_label: "Solo el dueño confirma la memoria",
  owner_switch_help: "Si lo activas, los miembros no pueden confirmar las propuestas. Si lo apagas, cualquier miembro puede confirmarlas.",
  owner_switch_saving: "Guardando…",
  owner_switch_on: "Ahora solo tú confirmas la memoria.",
  owner_switch_off: "Ahora cualquier miembro puede confirmar la memoria.",
  owner_switch_error: "No pudimos guardar el cambio. Prueba de nuevo.",
  owner_only: (entidad: Entidad) => `Solo el dueño de tu ${entidad} puede cambiar esto.`,
  reauth_title: "Vuelve a entrar para seguir",
  reauth_body: "Por seguridad, este cambio pide que hayas entrado hace menos de 10 minutos. Te enviaremos un enlace a tu correo y volverás aquí.",
  reauth_action: "Volver a entrar",
  hash_mismatch: "La propuesta cambió mientras la mirabas. Revísala de nuevo antes de confirmar.",
  not_pending: "Otra persona ya confirmó o descartó esta propuesta.",
  proposal_not_found: "Esta propuesta ya no existe. Actualizamos la lista.",
  stale: (ctx: PideContext) => `La entrada cambió después de esta propuesta. Descártala. ${pideProponer(ctx)}`,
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
