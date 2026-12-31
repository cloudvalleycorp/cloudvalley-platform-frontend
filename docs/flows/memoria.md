# Memoria (bloque de Configuración): contenido, flujo y textos

> **Nota de nombres (2026-12-26).** Este documento nombra campos y valores del contrato en español (por ejemplo `puede_confirmar`, `es_dueno`, `sesion_ia`, `solo_duenos`, `derecho`, `direccion`). Desde el 2026-12-25 los nombres vigentes del contrato están en inglés y se traducen con `docs/mcp/rename-mapping.md` del workspace (`can_confirm`, `is_owner`, `ai_session`, `owners_only`, `entitlement`, `direction`). Los textos visibles que describe siguen en español.

Paso T5-4 del proyecto MCP. Documento de `ux-flow-auditor`. **Versión 9, 2026-12-21 (edición final).**

**Por qué hay una versión 9.** Aplica la octava pasada (`ux-critic` A1 y A2; `product-architect-ux` J1 a J3). Solo cambian textos y criterios. R-7 y R-9 pasan a ser dependencias de publicación. Al final se agregan las listas "Para construir el frontend" y "Bloquea publicar, no construir".

**Por qué hubo una versión 8.** Aplica la séptima pasada (`ux-critic` Z1 a Z4, `product-architect-ux` H1 a H4). Retira P-11 y `ai_who_can_connect_inherited`. Pone R-17 al día con el worktree. Corrige la retención según D123. Solo cambian textos y criterios, sin alcance nuevo. La tabla "Qué cambió de v7 a v8" lo resume.

**Por qué hubo una versión 7.** Esta versión aplica la sexta revisión (`ux-critic` Y1 a Y3, `product-architect-ux` G1 a G3) y las decisiones del dueño del 2026-12-21:
- la regla "solo dueños" y su historial viven en la configuración de la propia organización y los hereda quien llegue;
- la decisión quedó registrada como D203;
- R-16 ya está implementado en el worktree `backend-mcp`.

La tabla "Qué cambió de v6 a v7" lo resume.

**Por qué hubo una versión 6.** Después de la quinta pasada (`ux-critic` X1 a X5; `product-architect-ux` F1 a F4), el dueño aprobó una serie de correcciones el 2026-12-21. El backend nuevo ya existe en el worktree `backend-mcp` y esta versión usa sus nombres reales: `POST /mcp-set-owners-only`, `mcp_access.owners_only_for` y los campos `direccion` y `solo_duenos` de `mcp-connections-list`. Los cambios están en la tabla "Qué cambió de v5 a v6".

**Por qué hubo una versión 5.** El dueño decidió el 2026-12-21, en el chat:
- el backend agrega `direccion` y `solo_duenos` a `mcp-connections-list` (R-11 y R-12);
- la regla "solo dueños conectan" pasa a manos del dueño de cada startup o fondo (R-14);
- quien no es dueño también ve que se puede conectar una IA.

Esta versión aplica esas decisiones, más las correcciones de la cuarta pasada (`ux-critic` W1 a W6; `product-architect-ux` A, B y C). La tabla "Qué cambió de v4 a v5" está al final.

**Por qué hubo una versión 4.** En la revisión de la v3, `ux-critic` pidió REHACER y `product-architect-ux` aprobó con cambios. El dueño aprobó lo que coincidía en las dos revisiones. Esta versión lo aplica: un solo bloque Conectar con Claude para conectar y desconectar, el 404 de revocar bien interpretado, el diálogo con `children` y los ajustes de texto y criterios. La tabla del final resume qué cambió de v3 a v4.

**Por qué hay una versión 3.** En la revisión de la v2, `ux-critic` pidió REHACER (acotado) y `product-architect-ux` aprobó con cambios. El dueño exige que no queden vacíos. Esta versión aplica todo: N1 a N8, los vacíos 1 a 12 y una sección nueva de casos extremos. Antes de `/impeccable shape` vuelve a pasar por los dos revisores, más `cybersecurity`, que revisa el texto de terceros, la desconexión desde el diálogo y la sesión larga para confirmar. No hay código.

**Fuentes, en el orden en que mandan** (aviso del dueño: el diseño puede estar desactualizado):

1. **Backend.** Worktree `C:/Users/mabus/cv-worktrees/backend-mcp`, rama `publicar/mcp-memoria-y-carga`, commit `0bd7307`. Archivos leídos:
   - `brain/*/main.py`;
   - en `shared/`: `brain.py`, `brain_web.py`, `brain_names.py`, `brain_content.py`, `brain_config.py`, `brain_offboard.py`, `mcp_views.py`, `mcp_messages.py`, `mcp_access.py`, `mcp_oauth_store.py`, `return_path.py`, `auth_helpers.py`, `account_deletion.py`, `org_deletion.py`;
   - `auth/mcp-connections-list` y `auth/mcp-connection-revoke`;
   - `scripts/data_inventory.py`;
   - `gateway/openapi.yaml`;
   - `docs/despliegue/memoria-web-contrato-y-despliegue.md`.
2. **Frontend.** Rama `feat/mcp-carga` (`23dc04a`), contrastada con `main` y con dos ramas más. Archivos: `src/App.tsx`, `src/pages/Settings.tsx`, `src/hooks/useSectionAnchor.ts`, `AppLayout.tsx`, `AppSidebar.tsx`, `ConfirmationDialog.tsx`, `src/lib/apiErrors.ts`, `analytics.ts`, `dataAccount.ts`, `src/pages/Login.tsx`. Catálogo de componentes.
3. **Decisiones.** `docs/decisiones/registro-decisiones.md` (D186 a D190), `docs/legal/*` del workspace y `docs/brain` del frontend.
4. **Diseño.** `docs/mcp/diseno-servidor-de-acceso-y-mcp.md`, solo como contexto. Las diferencias con el código están en la sección 12.

**Recorrido en navegador: NOT TESTED.**
- El bloque no existe en ninguna rama.
- Los 7 endpoints `brain-*` no están desplegados.
- `mcp-connections-list` y `mcp-connection-revoke` no tienen ruta en `gateway/openapi.yaml` [verificado].

**Nombre de la pestaña.** Es "Mi cuenta" (`Settings.tsx:54` [verificado en tres ramas]). "Tu cuenta" es un bloque que está dentro de esa pestaña. Desde esta versión, ningún texto manda a "Mi cuenta" para desconectar una IA: la desconexión vive en el bloque propio **Conectar con Claude** (sección 3.8), en la pestaña **Integraciones** (id `ai-connections`).

**Adiciones aprobadas por el dueño en esta versión:**
1. **R-8 es contrato decidido.** `brain-list-entries` devuelve solo las entradas vigentes, más dos campos aditivos: `archivadas` (entero) y `archivadas_truncado` (booleano).
2. **Bloque propio "Conectar con Claude"** en la pestaña Integraciones (id `ai-connections`). La idea sale del documento de Kool (sección 12).

---

## Resumen: los 5 cambios de mayor impacto

### 1. Una ruta propia que de verdad cambia la pestaña y el foco

Se agrega `/settings/memoria`, que sobrevive al ingreso: `return_path._RE` rechaza `?` [verificado].

Para que funcione, la pestaña y el bloque se derivan de la URL en cada navegación, no solo al montar la pantalla. Hoy `Settings.tsx:28` usa `useState` y `useSectionAnchor.ts:13` lee solo `?bloque=` [verificado]. El foco espera a que el bloque esté cargado y visible.

Confirmar cuesta **2 clics** desde el enlace de Claude y **3** desde la app.

### 2. Deshacer: una sola acción, con una casilla para desconectar también

Desconectar se ofrece solo cuando la conexión es propia y está activa. Ese dato sale de `mcp-connections-list`, que devuelve únicamente conexiones activas y vivas de quien mira.

En cualquier otro caso, la pantalla no afirma que la IA siga conectada. Antes de cada paso se vuelve a comprobar la sesión. Ningún fallo de reautenticación termina en un "Prueba de nuevo".

### 3. El bloque solo aparece donde sirve, y nombra la organización

Se muestra con `org_habilitada === true`, con datos o al llegar por el enlace. El vacío es honesto, y los textos que piden algo a la IA se eligen según si la persona tiene IA conectada.

### 4. Lo que el contrato no permite mostrar completo, se dice

Con R-8 (decidido), `brain-list-entries` trae solo las vigentes y el conteo de archivadas viene aparte. Si aun así la lista viene truncada, la pantalla lo dice ("Hay más en uso que no aparecen aquí"). Las conexiones de IA tienen un bloque propio y visible al lado de Memoria, en lugar de quedar escondidas en Mi cuenta.

### 5. Un vacío legal bloquea la publicación, no la construcción

`docs/legal` no menciona memoria, MCP ni la IA [verificado]. La sección 16 lista lo que hay que agregar, y lo gestiona el dueño (MCP-37). La auditoría de Deshacer de 365 días y la anonimización del `sub` al purgar están aprobadas (D198 punto 3, P-6), pero **hoy no existen en el código**: son dependencias de publicación (R-7 y R-9).

---

## 1. Objetivo, quién la usa y alcance

**Pregunta que responde el bloque:** "¿Qué sabe la IA de mi {nombre_org} y qué me pide que confirme?"

**Acción principal:** confirmar o descartar una propuesta, de a una.

**Hoy:** no existe. Claude deja un enlace que no lleva a nada.

**Entra** (scope-lanzamiento.md: memoria por organización y conector MCP con lista de conexiones; D166, D175, D186 a D188; ADR-0090; ADR-0096):
- "En uso", con la línea "Archivadas".
- "Por confirmar".
- La insignia.
- El interruptor del dueño.
- Deshacer, con la casilla para desconectar.
- El aviso fijo del fondo.
- La ruta `/settings/memoria`.

**Partición de la entrega:**

| Paso | Qué entrega | Depende de |
|---|---|---|
| **T5-4a** | El bloque Memoria completo, la ruta `/settings/memoria`, la insignia y el diálogo de Deshacer con la casilla. Lleva el cliente mínimo de conexiones: lee de `mcp-connections-list` solo `connections[].id`, `creada` y `org_habilitada`, y llama a `mcp-connection-revoke`. No hay ninguna lista de conexiones en `src/`, en ninguna rama [verificado] | R-0, R-6, R-8 |
| **T5-4b** | El bloque **Conectar con Claude** completo (sección 3.8): la ruta `/settings/conexiones-ia`, la lista con Desconectar por fila y sus estados | R-6 |

**Los dos pasos se publican juntos:** el diálogo de Deshacer enlaza a "Ir a tus conexiones".

**Bloqueo de publicación (no de construcción):** los textos legales de la sección 16 (MCP-37). Los gestiona el dueño.

**No entra en T5** (va al backlog):

| Fuera | ID |
|---|---|
| Archivar, restaurar o cambiar desde la web; ver la lista de archivadas y reemplazadas | MCP-50 |
| "Deshecho por" | MCP-51 |
| Pausar la memoria desde el admin | MCP-52 |
| Vista de solo lectura de pendientes para el miembro, historial de vencidas, correo por pendientes (también al perder el último dueño), confirmar en lote, caducidad programada | MCP-53 |
| Configuración por organización | MCP-55 |
| Deshacer o apagar con la memoria en pausa o en solo lectura | MCP-57 |
| Tope de 50 nombres | MCP-60 |
| Regla de retirada de la memoria del fondo cuando una startup se desconecta | **Nuevo**, a backlog con revisión de `cybersecurity` (vacío 5) |

---

## 2. Roles

Fuentes: contrato, sección b; `brain.py`; `mcp-connections-list`; `mcp-connection-revoke`; `auth_helpers.account_state` [verificado].

| Rol | Interruptor apagado | Encendido, con dueño activo | Encendido, sin dueño activo (cuenta como apagado) |
|---|---|---|---|
| **Founder dueño** | Ve todo. Confirma, descarta, deshace y cambia el interruptor. Puede desconectar sus propias IA activas desde el diálogo | Igual | No aplica |
| **Founder miembro** | Ve "En uso" y "Por confirmar", con insignia. Confirma, descarta y deshace. Si tiene una IA propia conectada (con la regla vigente en "todas las personas"), puede desconectarla desde el diálogo | Ve "En uso" sin Deshacer, una línea de estado y ninguna insignia | Igual que apagado, más `memory_no_owner` |
| **Investor dueño** e **investor miembro** | Igual que el founder de su mismo nivel, sobre la memoria del fondo, con el aviso fijo | | |
| **Admin de CloudValley** | Sin bloque y sin llamadas a la API (D186; `mcp-connections-list` responde 403 `role_not_allowed`) | | |
| **Sin cuenta o sin organización** | No aplica | | |

**Una persona tiene una sola organización.**
- Los claims llevan un solo `company_id` o `fund_id`, que `get_claims` revalida contra `allowed_users`. Si la organización cambia, `account_state` devuelve `org_changed` y la sesión deja de valer [verificado]. Por eso el bloque muestra siempre la memoria de la organización de la sesión.
- El bloque la nombra con `company_name` o `fund_name` de `AuthContext` [verificado: campos en `AuthContext.tsx:34`].

**Quién conecta una IA lo decide el admin, no una regla fija.**
- Quién puede conectar lo decide cada organización con `solo_duenos`, que fija su dueño (`POST /mcp-set-owners-only`). Si la organización no fijó nada, vale el ajuste global `owners_only` (`mcp_access.owners_only_for` [verificado]). El global hoy está apagado, así que conectan todas las personas con cuenta (D176). En el piloto **no** conectan solo los dueños.
- Los textos que piden algo a la IA se eligen por datos (sección 6), no por rol.

**Cambios en vivo:**
- **Si cambia `is_owner`:** `account_state` devuelve `owner_changed`, la sesión deja de valer y el siguiente pedido da 401. El bloque lleva al ingreso.
- **Si cambia el interruptor:** el siguiente 403 recarga el estado (sección 5).

### Cuándo se muestra el bloque

Solo para `user` o `investor` con organización, y en estos casos:
1. Se llegó por `/settings/memoria`.
2. `org_habilitada === true` (el dueño ve el interruptor antes de la primera propuesta).
3. `org_habilitada` es `false` o `null`, o falló la lista de conexiones: solo si hay al menos una entrada en uso o una pendiente.

**Plan:** el plan no cambia nada del bloque. El acceso a la memoria no consulta `entitlements`: `_gate` no lo lee [verificado]. La compuerta de solo lectura de los POST (`plan_read_only`) está dormida y, si llega, la maneja el aviso global existente.

---

## 3. Mapa de pantalla

### 3.0 Ruta, pestaña y foco (N1)

**Ruta.** En `App.tsx` se agrega `<Route path="/settings/memoria" element={<Settings />} />`. Hoy existe solo `/settings`, en la línea 118 [verificado].

**El bloque pedido se deriva en cada render:**
- si `location.pathname === "/settings/memoria"`, es `memoria`;
- si no, es `params.get("bloque")`, que sigue funcionando como alias.

**Pestaña de `Settings`.** Hoy es `useState` al montar, así que una navegación dentro de `/settings` no la cambia: por ejemplo, el ítem con insignia estando ya en Configuración, o atrás y adelante. Se especifica así:
- La pestaña inicial sale del bloque pedido.
- Un `useEffect` que depende de `location.key` vuelve a fijar la pestaña cada vez que cambia la navegación, con push, atrás o adelante.
- Un clic en la pestaña solo cambia el estado local y no toca la URL, para no ensuciar el historial.
- Alternativa equivalente que aceptamos: `key={location.key}` en el contenido de `Tabs`.

**`useSectionAnchor`.** Hoy lee solo `?bloque=` y su efecto depende de `[active, ready]`, así que volver al mismo bloque no vuelve a enfocar [verificado]. Se especifica así:
- Acepta un tercer parámetro opcional `fromPath` (el bloque derivado de la ruta), que tiene prioridad sobre la query.
- El efecto también depende de `location.key`.
- `ready` es `true` solo cuando el bloque Memoria terminó de cargar, está visible (cumple la regla de la sección 2) y tiene su `id` en el DOM.
- Si el bloque queda oculto (pausa o 404), el foco va a la línea `memory_paused`.

Criterios: CA-1, CA-23 y CA-24.

### 3.1 Ubicación y estados

**Ubicación.** `AnchorBlock id="memory" label="Memoria"` en su **pestaña propia "Memoria"** (decisión del dueño, 2026-12-31), **al final, después de Integraciones** (para que Integraciones no se corra al cargar). La pestaña solo existe cuando la sección sería visible (la sección avisa con `onReadyChange`/`onSettledChange`; el contador de pendientes del menú adelanta su aparición); un enlace directo (`/settings/memoria` o `?block=memory`) abre esa pestaña y, si no aplica, cae en Mi cuenta. El contador de pendientes vive en la pestaña Memoria. **Costo aceptado:** la sección queda montada siempre (`forceMount` con `hidden` fuera de su pestaña), unas 4 lecturas pequeñas y cacheadas por visita a Configuración; anotado en el backlog.

**Estados, en orden:**
1. **Admin o sin organización:** no se renderiza y no hay llamadas.
2. **No se renderiza** si `brain-count-pending` responde:
   - 403 `not_allowed`;
   - 503 `brain_disabled` o `config_invalid` (memoria apagada globalmente o en pausa para la organización);
   - 404 **sin `code`** (ruta inexistente en el gateway).

   Tampoco se renderiza si no cumple la regla de visibilidad. Si se llegó por la ruta propia, solo se ve la línea `memory_paused`.
3. **Cargando:** `SkeletonSection`.
4. **Error de carga:** texto en danger con `role="alert"` y un botón "Reintentar".
5. **Con datos o vacío:** se ve lo que sigue.

**Memoria en pausa para la organización (vacío 11).** El código no permite una vista de solo lectura: con `brain_disabled` para la organización, `_gate` también rechaza las lecturas (`brain.py:359` [verificado]). Por eso el bloque se oculta entero, sin Deshacer ni interruptor, y queda la línea `memory_paused` si se llegó por el enlace. Para tener solo lectura en pausa hace falta backend (MCP-57).

**Organización dada de baja** (`is_active: false`). `account_state` devuelve `org_down`, la sesión no vale y no se llega al bloque [verificado].

### 3.2 Encabezado
- Título: **Memoria**.
- `memory_intro`, con el nombre de la organización.
- `StatusBadge` "{n} por confirmar", solo si `puede_confirmar` y `n > 0`.
- En el fondo, `fund_memory_notice`, con ícono `Info`.
- **Línea `memory_connections_line`** ("Tus IA conectadas: {n}. Ver"):
  - `{n}` = `connections.length` de `mcp-connections-list`.
  - "Ver" es un enlace a `/settings/conexiones-ia` y deja el foco en ese bloque (mismo mecanismo de N1).
  - Se ve para toda persona de la organización (founder o investor, dueña o miembro), no solo para quien puede conectar.
  - **Cuándo aparece (W2):** si `n > 0`, o si `org_habilitada === true` y `interruptor !== false`. Con `n = 0` en ese caso dice "No tienes IA conectadas. Ver". En cualquier otro caso no aparece.
  - Si la lista falla o responde 403, la línea no aparece y Memoria sigue funcionando.
  - Clics de Memoria a Conexiones de IA: **antes**, 0 clics, pero había que desplazarse y encontrar el bloque; **ahora**, 1 clic, con el foco ya puesto. Desde la app: avatar, Configuración, Ver (3 con pendientes, 4 sin pendientes porque falta elegir la pestaña).
  - Criterio: CA-42.

### 3.3 Por confirmar (solo si `puede_confirmar`)

Sale de `brain-list-pending`, de la propuesta más antigua a la más nueva (hasta 200; `truncado` avisa si hay más). Los límites que ya existen están en la sección 13.

**Tarjeta de propuesta:**

| Parte | Campo | Cómo se muestra |
|---|---|---|
| Acción | `accion` | Badge neutral: "Nueva entrada", "Cambia una entrada", "Archiva una entrada" o "Restaura una entrada". Valor desconocido: "Propuesta" |
| Tipo | `tipo` | Badge neutral: Contexto, Regla de métrica, Glosario, Decisión, Criterio, Tesis o Criterio de seguimiento. Valor desconocido: "Otro" |
| Lo que dice hoy | `diff.antes` | Recuadro "Dice hoy". En una acción de archivar, el rótulo es "Se deja de usar" |
| Texto propuesto | `titulo`, `texto` | **Recuadro de tercero** (ver abajo) |
| Métrica | `metric_id` | Nombre conocido o el id en mono |
| Fecha | `fecha` | En el formato de la organización |
| Motivo | `motivo` | "Motivo según la IA, sin verificar: {motivo}" |
| Fragmento | `fragmento_fuente` | "Texto de origen, sin verificar: «…»" |
| Origen | `proponente_nombre`, `conexion.cliente`, `propuesta_por_ti`, `created_at` | `proposal_origin`, `proposal_origin_own` o `proposal_origin_no_connection` |
| Vence | `expires_at` | `proposal_expires_days`. Si quedan 3 días o menos: `proposal_expires_soon`, con ícono `Clock` y peso 500, sin color (en la marca, warning significa solo "Vencida") |
| Acciones | `proposal_id`, `hash` | **Confirmar** (secondary sm, siempre; ver DR-1) y **Descartar** (ghost sm). El hash no se muestra. Cuando una tarjeta sale de la lista (confirmada, descartada o recargada), el foco pasa al título de la siguiente tarjeta. Si no queda ninguna, pasa al subtítulo "Por confirmar" (CA-43) |

**Recuadro de tercero** (vacío 6). Cubre "Dice hoy", el texto propuesto, el motivo y el fragmento:
- Borde de 1px `--border-control` y fondo `--surface-sidebar` (componente `ThirdPartyText`, ya construido; `--border` daba poco contraste). Nunca colores de sistema (success, warning, danger, accent) ni íconos de estado.
- Rótulo fijo arriba, fuera del texto de tercero: **"Texto propuesto"**, o "Dice hoy".
- Sin autofoco en Confirmar. El foco inicial al llegar por la ruta va al encabezado del bloque.
- Prueba con textos que imitan al sistema: "✓ Verificado por CloudValley", "Confirmado automáticamente", "Error: confirma para continuar" y un título que copia el de una propuesta legítima. CA-27.

**Vencimiento con la tarjeta abierta.** Si llega `expires_at`, la tarjeta quita Confirmar, deja Descartar y muestra `proposal_expired_inline`.

### 3.4 Línea de estado
- Miembro con el interruptor encendido: `confirm_not_allowed_state`.
- Sin dueño activo (`tiene_dueno_activo === false`): se suma `memory_no_owner`. Si llega `null`, la línea no aparece.

### 3.5 En uso (todas las personas)

**Qué trae el contrato.**
- **Hoy** [verificado `listar_entradas`]: todas las entradas, en cualquier estado, con un tope de 400 (`QUERY_CAP`).
- **Con R-8** (contrato decidido por el dueño): solo las vigentes (`estado: "en_uso"`), `truncado`, y los campos aditivos `archivadas` (entero) y `archivadas_truncado` (booleano).

El cliente ordena por tipo y título. Si alguna vez llega una entrada con otro estado, la descarta: no la muestra.

**Línea fija `archived_count`** ("{n} entradas archivadas, que no se muestran aquí."):
- `{n}` sale del campo `archivadas`. **No se cuenta en el cliente.**
- Con `archivadas_truncado: true`, dice "Al menos {n} entradas archivadas, que no se muestran aquí."
- Con 0, o sin el campo, la línea no aparece: un backend sin R-8 no muestra una cifra inventada.

**Si `truncado`:** `entries_truncated`.

**Fila de entrada:**

| Parte | Campo | Cómo se muestra |
|---|---|---|
| Tipo, título, texto, métrica, fecha, motivo, fragmento | todos | Texto plano. Título en peso 500 |
| Origen | `autor_nombre`, `conexion` | `entry_origin` o `entry_origin_no_connection` |
| Confirmó | `quien_confirmo_nombre` | `entry_confirmed_by` |
| Versión | `version` | Solo si es mayor que 1 |
| Acción | `sesion_ia` | **Deshacer todo lo de esta conexión de IA** (ghost sm), solo si llegó `sesion_ia`. La lista es plana para todos y está ordenada por tipo (DR-2) |

### 3.6 Quién confirma (solo `es_dueno`)
`Switch` con label y ayuda. Muestra "Guardando…" y no se mueve hasta que responde el servidor. Si hay error, vuelve a la posición anterior.

### 3.7 Menú
La insignia aparece en tres lugares, solo si `puede_confirmar` y `n > 0`:
- en el botón del avatar, con `aria-label`;
- en el ítem Configuración, que con pendientes navega a `/settings/memoria`;
- en la pestaña de la organización (Memoria).

### Modales y paneles
- `ConfirmationDialog` de Deshacer (sección 4.5).
- `ConfirmationDialog` de Desconectar (sección 3.8).
- Panel de reautenticación en línea.

### 3.8 Conectar con Claude (un solo bloque para conectar y desconectar, T5-4b)

> **Rediseño de la ronda 6 (2026-12-31). Esta nota manda sobre el resto de la sección 3.8 donde lo contradiga.** El bloque pasa a llamarse **"Conectar con Claude"** (el id `ai-connections`, la ruta `/settings/conexiones-ia` y la pestaña "Integraciones" no cambian). Los textos vigentes salen de `src/lib/memoryText.ts`; "tu IA" pasa a "Claude" en intro, botones, capacidades y causas.
>
> **Disposición** (grilla `grid items-start gap-8 lg:grid-cols-2`, la de Configuración):
> 1. Izquierda, tarjeta "Conectar con Claude" (`ai_connections_title`, descripción `ai_connections_intro`). Orden interno: botón primario **Abrir Claude** (`ai_connect_open_client`, texto accesible con "se abre en otra pestaña"), pasos numerados **una sola vez**, frase de prueba por rol (`ai_connect_test_phrase`: startup «¿Qué métricas tengo cargadas?», fondo «¿Qué startups tengo conectadas?»; sale del catálogo, no de los pasos del servidor) y, como respaldo, la dirección en un campo de solo lectura con "Copiar dirección" (`ai_connect_address_input_label`, `ai_connect_address_fallback`).
> 2. Derecha, tarjeta "Qué puedes hacer con Claude" (`ai_can_do_title`, `ai_can_do_intro`), visible, con `ai_can_do_startup` o `ai_can_do_fund`, la nota `ai_can_do_startup_note` (solo startup) y la línea "No puede..." (`ai_can_do_startup_not_yet` / `ai_can_do_fund_not_yet`), ambas en texto secundario.
> 3. A todo el ancho: "Tus conexiones" (`ai_connections_list_label`; vacío: solo `ai_connections_empty_help`) y, al final y solo para dueños, "Quién puede conectar Claude" (`ai_who_can_connect_title`). En pantallas angostas, con conexiones existentes, "Tus conexiones" sube al principio y el botón Abrir pasa a secundario.
> 4. Se eliminan `ai_connect_how`, `ai_connect_first_step`, `ai_connect_title` ("Conectar una IA"), `ai_connect_address_label`, `ai_connections_empty` y `ai_connect_no_plan_empty`. Hay un solo juego de instrucciones.
>
> **Clientes agrupados.** El servidor envía un cliente por registro; la vista los agrupa por nombre normalizado (`groupClients`, `memoryLogic.ts`). Un solo botón Abrir (gana el cliente cuyo `open_url` lleva parámetros; si empatan, el primero) y los pasos de ese cliente. Los pasos de los otros registros del mismo nombre van plegados en "Otra forma de agregarlo" (`ai_connect_other_way`). Sin ningún `open_url`: pasos sin botón. La vista quita del final de cada paso del servidor la frase "Para probar, ..." (`stripTestExample`). **Deuda de datos:** corregir los pasos guardados (tildes y el ejemplo "mis métricas") y retirar esa limpieza.
>
> **Sin plan (solo startup).** `pauseCause` evalúa el plan únicamente para `role === "user"` (el fondo no tiene plan, D178: nunca ve Premium ni Tu plan). `entitlement === false`: tarjeta "Conectar con Claude está incluido en Premium" (`ai_premium_title`, `ai_premium_cause`), sin dirección, pasos, Abrir ni Copiar; la dueña ve "Hablar sobre Premium" (botón primario, `mailto`) y "Ver Tu plan" (`/plan`); el miembro ve solo `ai_connect_no_plan_member`. Junto a ella, "Qué puedes hacer con Claude". Con conexiones guardadas, "Tus conexiones" sigue con el aviso (`ai_connect_no_plan`, `ai_connect_no_plan_saved_member` o `..._owners_only`, que conservan lo de deshacer una carga reciente), "En pausa por el plan" y Desconectar. No se muestra "Quién puede conectar".
> **`entitlement === null` (lectura fallida):** causa `plan_unknown`, `ai_plan_unknown` ("No pudimos comprobar tu plan. Prueba de nuevo en unos segundos.") con Reintentar; nunca el bloque de conectar ni un error rojo.
> **Otras causas** (`global`, `org`, `owners`): la causa primero, sin dirección ni pasos, y a la derecha las capacidades.
>
> **Decisiones citadas:** D224 (conectar con Claude solo con Premium, sin paso a paso para quien no lo tiene) y D227 (al vencer el plan se conserva deshacer una carga reciente). El nombre de cada conexión es el que declara la propia app: la fila dice "Se identifica como «nombre»" (con `<bdi>`), nunca un nombre confirmado.
>
> **Barrido de "IA" (ronda 6):** si el texto habla de la conexión de CloudValley con Claude, dice "Claude"; los textos sobre una conexión concreta dicen "esta conexión" y el nombre sale del dato ("Se identifica como «nombre»"). Quedan con "IA" la etiqueta de origen de Métricas ("Cargado desde una IA", otra superficie) y, en la pantalla de permiso, "tu asistente de IA" porque ahí la app puede ser otra.
>
> **Procedencia:** hoy el producto solo habilita Claude como cliente, pero los textos de procedencia dicen "esta conexión" y no afirman el cliente (el nombre lo declara la app). "Claude" queda donde invita a actuar.
>
> **Pendientes (backlog):** el costo de montaje permanente de la pestaña Memoria; sesión vencida que redirija con destino `/settings/memoria`; Reintentar de Memoria sin `loading`.
>
> **Tolerancia del contrato.** `direction` y `clients` pueden faltar o ser `null` (el servidor dejará de enviarlos sin plan). Con acceso y sin dirección se muestra el error ya conocido `ai_connect_address_error`.

**Dónde va.** `AnchorBlock id="ai-connections" label="Conectar con Claude"`, en la pestaña **Integraciones** de Configuración (ADR-0021). Orden vigente: ver la nota de rediseño de arriba (Conectar y Qué puedes hacer en dos tarjetas, luego Tus conexiones y, al final y solo para dueños, Quién puede conectar).

**Ruta.** `/settings/conexiones-ia`, con el patrón de N1: el bloque se deriva de `pathname` y `"conexiones-ia"` entra en `SETTINGS_BLOCKS`.

**Por qué va en la pestaña Integraciones.** Cada conexión da acceso a los datos de una organización (`mcp-connections-list` filtra por la organización de la sesión [verificado]). Además, quien deshace en Memoria necesita desconectar sin buscar. Ver la sección 12.

**Dependencias de publicación.**
- **R-11 (`direccion`):** sin este campo T5-4b no se publica. Así ninguna pantalla pide copiar una dirección que no muestra (W1).
- **R-12 (`solo_duenos`) y R-14 (`POST /mcp-set-owners-only`):** construidos en el worktree `backend-mcp`, sin desplegar.
- **R-16 (`tiene_dueno_activo`):** implementado en el worktree `backend-mcp`, sin desplegar [verificado `auth/mcp-connections-list/main.py:115`, `shared/mcp_access.py:126-155`]. En navegador: NOT TESTED.
- **R-17 (historial en la configuración de la organización):** construido en el worktree `backend-mcp`, sin desplegar ni probar en navegador [verificado `shared/mcp_access.py:29-31, 158-177`].

**Qué trae el contrato** (`GET /mcp-connections-list`, worktree `backend-mcp` [verificado `auth/mcp-connections-list/main.py`]):
- `connections[]`: `id`, `cliente`, `estado` (siempre `"active"`), `creada`, `vence`, `ultimo_uso` y `alcance`.
- `derecho`: en una startup, Premium vigente con `ai_load`; en un fondo, siempre `true`.
- `org_habilitada`.
- `interruptor`: el interruptor **global** del acceso por MCP.
- `clientes[]`: `nombre`, `url_abrir` y `pasos`. Si falla la lectura llega `[]`, nunca `null`.
- `direccion`, aditivo: sale de `MCP_SERVER_RESOURCE_URL`, la misma variable que lee `mcp-server`. Es `null` si la variable falta o no es una URL https.
- `solo_duenos`, aditivo: el valor **vigente** de la organización, o `null` si no se pudo leer. Lo ven igual dueños y miembros.
- `tiene_dueno_activo`, aditivo (R-16): `true` si hay al menos una persona dueña activa, con la misma definición que D187 (`brain.org_has_active_owner`); `null` si no se pudo leer.

`solo_duenos` ya llega **efectivo**: sin dueño activo vale `false` (`owners_only_for`). Si no se pudo leer si hay dueño, vale lo guardado.

`derecho`, `org_habilitada`, `interruptor`, `direccion` y `solo_duenos` pueden venir `null`.

**Criterio de despliegue:** `direccion` de `mcp-connections-list` tiene que ser igual al `resource_url` de `mcp-server`. Son dos despliegues que leen la misma variable, y si difieren la IA no conecta.

**Quién decide "solo dueños"** (D203; la decisión responde a un pedido explícito del dueño, así que el punto 4 de D189, "hay demanda hoy", se cumple) [verificado `shared/mcp_access.py:133-180`, `auth/mcp-set-owners-only/main.py`]:
- **Lo que fijó la organización manda.** Se guarda en `core/mcp_org_settings/{tipo}:{id}.solo_duenos`, que entra en el inventario de datos y se borra con la organización.
- **Si la organización no fijó nada, vale el ajuste global `owners_only`.** Hoy está apagado: conectan todas las personas (D176). R-14 **no** reemplaza el ajuste global.
- **Decisión del dueño (2026-12-21): el admin no fuerza "solo dueños" a toda la plataforma.** No hay pantalla de admin para ese ajuste: no hay nada que retirar en el frontend.
- **Efecto a la vista:** si el global estuviera encendido y la organización no fijó nada, el dueño vería "Solo los dueños" marcado sin haberlo elegido. Al volver a "Todas las personas", se guarda un `false` explícito para la organización.
- **Un campo presente que no es booleano** cuenta como encendido (falla cerrada).
- **`POST /mcp-set-owners-only {valor}`:**
  - solo la persona dueña según los claims vivos; un miembro, el admin o una cuenta sin organización reciben 403 `not_allowed`;
  - pide sesión reciente de 10 minutos; si no la hay, 401 `reauth_required`;
  - `valor` tiene que ser un booleano estricto; si no, 400 `invalid_request`;
  - guarda el valor y su historial en una sola transacción, dentro del mismo documento `mcp_org_settings` (R-17, G1). Ya **no** escribe en `mcp_config_audit`:
    - el historial (quién, cuándo, valor anterior y nuevo, últimas 50 entradas) vive en el mismo documento `mcp_org_settings`;
    - se escribe en la misma transacción y se borra con la organización;
    - borrar a una persona **no** toca la regla ni el historial (D123; prueba en `tests/test_privacidad.py:642`). El identificador interno de quien cambió la regla queda en el historial mientras la organización exista, sin nombre ni correo;
    - **el historial no se muestra en pantalla a nadie**: es un registro para soporte;
  - repetir el mismo valor responde 200 y **no** agrega una entrada al historial ni cambia `set_by` (Z3) [verificado `mcp_access.py:165-166`] (CA-65);
  - respuesta: `{solo_duenos}`.
- **Sin dueño activo (D203 punto 2, decisión del dueño, Y1 y G3):**
  - La regla y su historial viven en la configuración de la organización. Se comparten entre sus dueños, la hereda quien llegue y **no se apaga al irse el último dueño** (se descartó la opción A).
  - Sin dueño activo, rige apagada **al decidir**: `owners_only_for` lo calcula al leer y no escribe nada.
  - Cuando vuelve un dueño, rige otra vez lo guardado.
  - **Diferencia con D187:** en Memoria, el interruptor "Solo el dueño confirma" se apaga de forma persistente, en la misma transacción en que se va el último dueño. Aquí no se escribe nada: el valor guardado queda y vuelve a regir.
  - **Efecto:** mientras no hay dueño, los miembros pueden conectar. Si la regla guardada era "solo dueños", al llegar un dueño esas conexiones quedan en pausa en 15 minutos como máximo.
  - **El dueño nuevo ve una regla que no eligió:** ve "Solo los dueños" marcado y la línea `ai_owners_only_effect` (Z1), la misma que ve cualquier dueña con la regla encendida, venga de quien venga. No hace falta saber quién la fijó.
  - **Riesgo declarado (Z2):** sin dueño activo, el miembro conecta porque `solo_duenos` vigente es `false`. Si entra un dueño, su IA queda en pausa en 15 minutos como máximo, sin aviso previo. Avisarle exigiría exponer el valor guardado (otro campo), que no está en el alcance. Está en la lista de firmas pendientes de `cybersecurity` (C-3).
  - El miembro ve lo que corresponde al `solo_duenos` efectivo. Sin dueño activo llega `false`, así que ningún texto lo manda a pedírselo a un dueño que no existe (CA-55, CA-61).

**Qué pasa al encender "solo dueños"** (decisión cerrada, D203 punto 3: es reversible y no revoca) [verificado `shared/mcp_oauth_store.py:527-551`]:
- Las conexiones de los miembros **no se borran**: el barrido no las revoca.
- Dejan de funcionar cuando la IA renueva su acceso, en **15 minutos como máximo** (`access_ttl_min`, techo 15). La renovación responde `member_not_allowed`.
- Las de los dueños siguen igual.
- **No prometemos que vuelvan a funcionar sin reconectar** al pasar a "Todas las personas": no se probó con un cliente real (CA-58, NOT TESTED). El texto dice que puede hacer falta reconectar.
- Las propuestas ya hechas por esas IA **siguen pendientes y se pueden confirmar**, y Deshacer sigue disponible. Memoria no depende de que la conexión esté activa: `brain_names.connection_info` no lo verifica [verificado].
- Cuánto dura una conexión lo fija el admin (`connection_ttl_hours`, entre 1 y 2160 horas, inicial 720) desde que se activa. Ningún texto promete un plazo fijo.

**Dueño que deja de serlo** [verificado `shared/mcp_account.py:15`]: `owner_changed` revoca su conexión (motivo `org_changed`), sin importar la regla (CA-57).

**Qué ve cada persona** (cuando `org_habilitada === true` e `interruptor !== false`):

| Persona | Qué ve | Acción principal |
|---|---|---|
| Dueña, startup o fondo | Interruptor "Quién puede conectar una IA" (`ai_who_can_connect_*`), dirección, "Copiar dirección", instrucciones y sus conexiones | Copiar dirección |
| Miembro, con `solo_duenos === false` | Dirección, "Copiar dirección", instrucciones y sus conexiones | Copiar dirección |
| Miembro, con `solo_duenos === true` | `ai_connect_owners_only`, sin dirección ni botón de copiar, y sus conexiones (que dejaron de funcionar), con Desconectar | Ninguna para conectar; Desconectar en lo suyo |
| Admin | No ve el bloque (403 `role_not_allowed`) | Ninguna |

Ningún texto nombra a una persona: se habla del "dueño de tu {entidad}", con `entityWords` (startup o fondo).

**La dueña ve siempre el interruptor**, también si su startup no tiene el plan (paso 3) o si la organización no está habilitada (paso 2). El orden de los textos decide qué se ve para conectar, no oculta el interruptor. Solo con el interruptor global apagado (paso 1) no aparece.

**Interruptor del dueño "Quién puede conectar una IA".**
- **Componente:** `RadioGroup` con dos opciones: `ai_who_can_connect_all` y `ai_who_can_connect_owners`. Debajo del radio va **una sola** línea, nunca dos:
  - con `solo_duenos === false`, la ayuda `ai_who_can_connect_help`;
  - con `solo_duenos === true`, `ai_owners_only_effect` (Z1), venga la regla de la propia dueña, de otra dueña o del ajuste global. Esto quedó aceptado como decisión (J3);
  - con `solo_duenos === null`, solo `ai_who_can_connect_unknown`, sin ayuda, sin línea de efecto y sin opción marcada (A2). La opción marcada es la de `solo_duenos` vigente, que puede venir del ajuste global (CA-59).
- **Antes de enviar:** el diálogo relee `mcp-connections-list` para tomar el valor vigente. Si ya vale lo elegido (otra dueña lo cambió), no se envía nada y se muestra `ai_who_can_connect_already` (Y3). Nunca dice "Guardamos" sin haber guardado.
- **Dos dueñas a la vez:** gana la última escritura, las dos quedan auditadas y se relee después de guardar (CA-56).
- **Pasar a "Solo los dueños":** pide confirmar con `ConfirmationDialog` (`ai_owners_only_confirm_title`, `ai_owners_only_confirm_body`).
- **Volver a "Todas las personas":** no pide confirmación.
- **Al guardar:** se relee `mcp-connections-list` y se muestra `ai_who_can_connect_saved`. Nada se da por guardado antes de la respuesta del servidor.
- **Sin sesión reciente** (401 `reauth_required`): el mismo panel de reingreso que el interruptor de Memoria (4.4), con `reauth_body_connect`. No se escribe nada.
- **Errores:** 403 `not_allowed`, 400, 503 o error de red, con `ai_who_can_connect_error`. El valor vuelve al último que confirmó el servidor.
- **Opción inicial:** cuando la respuesta trae `solo_duenos === null`, no hay ninguna opción marcada y se muestra `ai_who_can_connect_unknown`.

**Qué se muestra para conectar**, evaluado en este orden:
1. `interruptor === false`: `ai_connect_paused`, más `ai_connect_paused_saved` cuando hay conexiones. Sin dirección ni instrucciones ni interruptor del dueño.
2. `org_habilitada === false`: `ai_connect_org_disabled`. Sin dirección. Si hay conexiones, la lista y Desconectar.
3. `derecho === false` (startup sin el plan que incluye `ai_load`): `ai_connect_no_plan` con conexiones (dueña); `ai_connect_no_plan_empty` con lista vacía; para el miembro, `ai_connect_no_plan_saved_member` con conexiones, o `ai_connect_no_plan_saved_member_owners_only` si `owners_only` es true, más `ai_connect_no_plan_member(entity)`. Sin dirección. Si hay conexiones, la lista con el badge "En pausa por el plan" y Desconectar.
4. `solo_duenos === true` y la persona no es dueña: `ai_connect_owners_only`. Como `solo_duenos` ya llega efectivo, no hace falta mirar `tiene_dueno_activo` (Y2).
4b. `solo_duenos === null` y la persona no es dueña: se sigue al paso 5, con `ai_connect_owners_unknown` sobre la dirección (CA-62). Si también `tiene_dueno_activo === null`, se muestra igual la línea, que no afirma nada: solo avisa que no se pudo confirmar.
5. En otro caso: `ai_connect_address_label` con `direccion`, "Copiar dirección" e instrucciones.
   - Las instrucciones salen de `clientes[]` (dato del admin, no pestañas fijas en el código).
   - Si `clientes` viene vacío o `null`: `ai_connect_no_clients`.

Si un campo viene `null`, no se afirma nada sobre él: se sigue al paso siguiente. Excepción: con `direccion` en `null` no hay dirección ni "Copiar dirección", y se muestra `ai_connect_address_error`. Como `clientes` nunca llega `null` (falla como `[]`), `ai_connect_no_clients` cubre los dos casos.

**Tu plan y la conexión de una IA.** La dueña ve `ai_connect_no_plan_see_plan`, con el enlace a `/plan`, y Tu plan enlaza a Conectar con Claude con "Ver qué puedes hacer con Claude" (`AI_CAN_DO_LINK`). Con eso R-15 queda cerrado para el enlace. Sigue abierto el contraste de planes en Tu plan. Además:
- dueña: `planContactMailto`, que ya existe;
- miembro: "coméntaselo al dueño", como `PREMIUM_OFFER.member`.

**Roles.**
- Cada persona ve y desconecta solo sus propias IA [verificado en los dos endpoints]. El dueño no ve ni desconecta las de otras personas (corte 2). Lo dice `ai_connections_scope`.
- **No existe un endpoint para "Desconectar todas mis IA".** Existe `revoke_all_for_user` (`mcp_oauth_store.py:466`), pero solo lo usan las bajas [verificado]. Va al backlog.

**Visibilidad (W2, resuelve la contradicción de la v4 entre el paso 3 y la regla de visibilidad).**
- **Fuera de la ruta,** el bloque aparece si la persona tiene al menos una conexión, o si `org_habilitada === true` e `interruptor !== false`. Es la misma regla que la línea del encabezado.
- **Por la ruta `/settings/conexiones-ia`,** el bloque aparece siempre y muestra el texto que toque según el orden de arriba. Con `org_habilitada === false`, ese texto es `ai_connect_org_disabled`.
- **Si la lista falla:** fuera de la ruta, el bloque se oculta (CA-44); por la ruta, muestra el error con Reintentar.

**Fila de conexión** (en el orden del servidor, de la más nueva a la más vieja):

| Parte | Campo | Cómo se muestra |
|---|---|---|
| IA | `cliente` | "Una IA que se identifica como «{cliente}»". Texto plano. Si el nombre viene vacío: "Una IA sin nombre" |
| Estado | `interruptor`, `org_habilitada`, `derecho`, `solo_duenos` | Badge neutro, siempre sin color de éxito ni de error. Sale de la función pura `pauseCause` (una sola causa, gana la primera que se cumple): `interruptor === false` ("global"), luego `org_habilitada === false` ("org"), luego `derecho === false` solo en startup ("plan"), luego `solo_duenos === true` siendo miembro ("owners"), y si no `null`. Global, org y owners muestran "En pausa"; plan muestra "En pausa por el plan"; `null` muestra "Conectada". Con `interruptor === false` y `derecho === false` la fila dice "En pausa". Desconectar siempre está disponible. El interruptor global detiene también las conexiones existentes (503 `mcp_disabled`) sin revocarlas [verificado en el backend]. La misma causa decide la línea del bloque (`connectBlock`) y la línea de Memoria. |
| Conectada | `creada` | "Conectada el {fecha y hora}" |
| Último uso | `ultimo_uso` | "Último uso: {fecha relativa}", o "Todavía no la usaste" |
| Vence | `vence` | "Vence el {fecha}", con énfasis sin color si faltan 3 días o menos |
| Acción | `id` | Button danger sm **Desconectar** |

Por qué "En pausa": el servidor MCP niega cada llamada sin `ai_load` (403 `plan_no_ai`) y con la organización deshabilitada (`check_access`), pero no revoca la conexión [verificado `shared/mcp_facade.py:104-131`]. La conexión sigue guardada y no funciona.

**Dos conexiones con el mismo nombre** se distinguen por "Conectada el" con fecha y hora, y por "Último uso", que siempre se muestran.

**Desconectar** (`ConfirmationDialog` destructivo: `ai_disconnect_title`, `ai_disconnect_body`, `ai_disconnect_action`; el foco inicial va en Cancelar):
1. `POST /mcp-connection-revoke {connection_id}`. No pide sesión reciente (`legal_exempt=True` [verificado]).
2. Según la respuesta:
   - **200,** también cuando la conexión ya estaba revocada en otra pestaña (`revoke_family` es idempotente [verificado `mcp-connection-revoke/main.py:83-91`]): toast `ai_disconnected`, se recarga la lista y la fila sale.
   - **404 `connection_not_available`:** no significa "ya estaba desconectada". Se recarga la lista para decidir: si el `id` ya no está, toast `ai_not_in_list`; si sigue, `ai_disconnect_error` en el diálogo. Se prueba con un doble.
   - **404 sin `code`, 503 o error de red:** `ai_disconnect_error`, con el diálogo abierto.
   - **401:** lleva al ingreso con `next=/settings/conexiones-ia`.

**Estados del bloque.**
- **Carga:** `SkeletonSection`.
- **Vacío:** solo `ai_connections_empty_help` y solo si no hay causa de bloqueo; el bloque Conectar ya dice qué hacer.
- **Error de carga:** `ai_connections_load_error`, con Reintentar (solo por la ruta; si no, el bloque se oculta).

**Dependencia de gateway:** `mcp-connections-list`, `mcp-connection-revoke` y la función de R-14 necesitan ruta (R-6).

**Marca en el otro flujo.** En `conectar-con-tu-ia-mcp.md` quedan como **corte 2** o sin endpoint:
- ver y desconectar las IA de otras personas;
- "Desconectar todas mis IA";
- las filas de habilitar miembros;
- los pedidos pendientes;
- "Pedir permiso a tus startups".

También se marca como reemplazado el vencimiento deslizante.

Criterios: CA-38 a CA-41, CA-44, CA-45 y CA-47 a CA-54.

**Pregunta abierta P-10** (aviso para que el dueño sepa que puede elegir quién conecta): ver la sección 10.

---

## 4. Flujos paso a paso

Se descartó una entrada propia en el menú lateral, porque el alcance excluye la navegación nueva (ADR-0016).

| Tarea | Camino | Clics |
|---|---|---|
| Confirmar o descartar desde el enlace | Enlace, Confirmar | **2** |
| Confirmar desde la app | Avatar, Configuración (va a `/settings/memoria`), Confirmar | **3** |
| Ver "En uso" sin pendientes | Avatar, Configuración, pestaña | **3** |
| Interruptor | Avatar, Configuración, pestaña, switch | **4** (3 con pendientes) |
| Interruptor sin sesión reciente | Lo anterior hasta el switch, Confirmar que soy yo, Enviarme el enlace, abrir el correo, switch | **8** nominal (7 con pendientes). "Abrir el correo" son varias acciones: ir al correo, encontrar el mensaje, abrirlo y pulsar el enlace |
| Deshacer | Avatar, Configuración, pestaña, Deshacer, confirmar | **5** |
| Deshacer y desconectar una IA propia | Lo mismo, marcando la casilla | **6** |
| Deshacer sin sesión reciente | Avatar, Configuración, pestaña, abrir la entrada, Deshacer todo lo que anotó esta IA (el panel aparece dentro del detalle), Confirmar que soy yo, Enviarme el enlace, abrir el correo, de vuelta en Memoria: abrir la entrada, Deshacer todo, confirmar | **11** nominal (12 con la casilla); "abrir el correo" son varias acciones. El reingreso no reabre el diálogo: la persona repite desde la entrada |
| Ir de Memoria a Conexiones de IA | "Ver" en la línea de IA conectadas | **1** (antes 0, pero había que desplazarse y encontrar el bloque) |
| Conectar una IA desde CloudValley | Avatar, Configuración, pestaña, Copiar dirección (desplazándose); el resto ocurre en la IA y en Permitir | **4** (3 con pendientes, porque Configuración ya abre la pestaña) |
| Desconectar una IA, desde dentro de Memoria | Ver, Desconectar, confirmar | **3** |
| Desconectar una IA, desde la app | Avatar, Configuración, Ver, Desconectar, confirmar (más la pestaña si no hay pendientes) | **5** (6 sin pendientes) |
| Dueño: cambiar "Quién puede conectar una IA" a solo dueños | Avatar, Configuración, pestaña, opción, confirmar | **5** (4 con pendientes; sin sesión reciente, más los 3 pasos del enlace) |

### 4.1 Ver
1. Al abrir la app se pide `brain-count-pending` (solo `user` o `investor` con organización).
2. Al abrir el bloque se piden en paralelo `brain-list-entries`, `mcp-connections-list` y, si `puede_confirmar`, `brain-list-pending`.

### 4.2 Confirmar
1. La persona pulsa **Confirmar** (deshabilitado mientras corre, para evitar el doble clic).
2. Se envía `POST /brain-confirm {proposal_id, hash}`.
3. Respuesta 200: `memory_confirmed` o `memory_already_confirmed`. Se recargan "En uso" y la insignia.
4. Con `hash_mismatch`, `stale`, `proposal_tampered`, `not_pending` o `not_found`, se recarga `brain-list-pending` y la tarjeta se reemplaza. Nunca se reenvía el hash viejo.
5. `reauth_required` solo puede salir si la propuesta es de nivel alto o si la sesión tiene más de 30 días. En ese caso el panel aparece en la tarjeta.
6. **Sesión larga para confirmar (decisión D y vacío 12):** se acepta para el piloto. Queda registrado quién confirmó (`quien_confirmo` y `resolved_by`) y desde qué conexión vino la propuesta (`sesion_ia` de la entrada) [verificado en `listar_entradas` y `_resolve_tx`]. `cybersecurity` lo firma antes del despliegue.

### 4.3 Descartar
Se envía `POST /brain-discard {proposal_id}`, sin diálogo. Respuesta 200: `proposal_discarded`.

**Qué pide sesión reciente (verificado en el servidor).** Solo "Deshacer todo lo de esta conexión" (`revertir_lote`) y el interruptor del dueño piden sesión **reciente** (10 minutos). Crear, editar y archivar una entrada piden sesión **válida** (30 días), no reciente: si el servidor igual responde `reauth_required`, se muestra el mismo panel dentro del diálogo donde se pulsó.

### 4.4 Interruptor
1. Al pulsarlo se lee `brain-count-pending`. Si `sesion_reciente` es `false`, aparece el panel de reautenticación (`reauth_*`), que lleva a `/login?reauth=1&next=%2Fsettings%2Fmemoria`. La intención no se guarda y la URL de vuelta no lleva consulta: el servidor descarta cualquier `next` con `?`, `=` o `&`. Login, con sesión y `reauth` exactamente "1", no redirige: muestra el correo de la sesión en solo lectura y envía siempre ese correo; el `next` es `/settings/memoria` salvo otra ruta interna válida sin consulta. Con 429 o 503 no dice "enviado". En este modo el login muestra arriba la línea `reauth_login_intro` con el enlace `reauth_login_back`, la pista `reauth_login_email_hint`, el botón `reauth_login_submit` y, al enviar, `reauth_login_sent` (sin las frases del login normal). El caso del enlace de reingreso vencido (`error=invalid_link`) se describe en 4.4b. "Enviar otro enlace" reenvía directo, con un clic, y se habilita a los 65 s (el login normal, a los 60 s) para no caer en la ventana de 60 s del servidor. El panel (`reauth_*`) aparece en el lugar donde se pulsó la acción: dentro del detalle de la entrada, en la tarjeta de la propuesta, bajo el interruptor. Al volver, la persona vuelve a pulsar la acción.
2. Si la sesión es reciente, se envía `POST /brain-set-confirm-option {valor}`. Respuesta 200: el toast que corresponda.
3. Si llega `reauth_required`, el switch vuelve a su lugar y aparece el panel.

### 4.4b Login en reingreso (ronda 8)
Solo con sesión. Se entra por `reauth=1` (valor exacto) o por `error=invalid_link` **con una marca vigente**: al enviar con éxito en reingreso, Login guarda `cv_reauth_sent_at` (hora en ms) en `localStorage` (no en `sessionStorage`: el enlace del correo se abre en otra pestaña), vigente 30 minutos. Sin marca vigente (ausente, no numérica, futura, caducada), `invalid_link` con sesión redirige a "/" como antes (un enlace viejo, una invitación o un enlace ya usado no abren el reingreso). El envío de un login normal la borra, y la marca se consume al leerla: Login la lee una sola vez al montar (estado inicial) y la borra de `localStorage` en un efecto, así que solo cubre el "segundo clic" inmediato y no los 30 minutos siguientes. Un reload tras consumirla redirige a "/" (aceptado). La marca es una heurística del navegador, no de la persona: otra persona en el mismo navegador, o la misma en otro, no se distingue. En reingreso no se llama a `rememberNext` (el destino ya viaja en el token).

| Estado | Qué ve la persona |
|---|---|
| Entrada por `reauth=1` | `reauth_login_intro`, enlace `reauth_login_back` a `reauthNext(next)`, correo de la sesión en solo lectura con `reauth_login_email_hint`, botón `reauth_login_submit`. Sin el pie "Te enviamos un enlace a tu correo. Sin contraseña." |
| Entrada por `invalid_link` con marca | Lo anterior, pero sin la tarjeta genérica "El enlace expiró…" y sin `reauth_login_intro`: un solo mensaje, `reauth_login_link_used` (con `role="alert"`), encima del enlace Volver. El mensaje desaparece en cuanto se envía un enlace nuevo (`sent`) |
| `invalid_link` sin marca | Redirige a "/" |
| Enviado | `reauth_login_sent` con el correo de la sesión (un solo texto, con o sin pestaña nueva), sin el correo de contacto en texto plano; debajo, el mismo bloque del login normal con el enlace "escríbenos" (`mailto:team@cloudvalley.vc?subject=Confirmar%20que%20soy%20yo`); se guarda la marca |
| Cooldown | "Reenviar en Ns" deshabilitado 65 s; luego "Enviar otro enlace" reenvía con un clic |
| 429 | `reauth_login_rate_limited` en el formulario; sin aviso de envío ni marca |
| Fallo de red o 503 | `reauth_login_error`; sin aviso de envío ni marca |
| Correo | Siempre el de la sesión, nunca el input ni el DOM |

Los paneles de Guardar y Confirmar (borrador o propuesta en pantalla) son un enlace real (`<a target="_blank" rel="noopener noreferrer">`, sin `window.open`) a este Login en una pestaña nueva, y avisan "Se abrirá en otra pestaña. Cuando confirmes, vuelve aquí y pulsa Guardar" (o Confirmar). Un enlace pulsado no lo bloquea un bloqueador de ventanas y se abre también con clic medio. El detalle de Deshacer todo y el interruptor del dueño navegan en la misma pestaña (no hay borrador que perder). Si Deshacer un archivado recibe `reauth_required`, el aviso es el de las demás fallas de deshacer: `archive_undo_reauth` ("No pudimos deshacer. La entrada quedó archivada.") con la acción "Crear de nuevo" (abre el formulario con el borrador); no ofrece "Confirmar que soy yo".

Criterios de aceptación:
- CA-R8-1: con sesión, `error=invalid_link` y marca vigente, se ve el reingreso; sin marca (o caducada, no numérica o futura), redirige a "/".
- CA-R8-2: un 429 en reingreso muestra `reauth_login_rate_limited`, no dice "enviado" y no guarda la marca.
- CA-R8-3: un fallo de red o un 503 muestra `reauth_login_error`, no dice "enviado" y no guarda la marca.
- CA-R8-4: tras enviar, el reenvío sigue deshabilitado a los 60 s, se habilita a los 65 s y reenvía con un clic.
- CA-R8-5: el panel con `newTabHint` es un enlace real con `target="_blank"` y `rel` con `noopener`, y no llama a `window.open`; sin `newTabHint` navega como antes.
- CA-R8-6: la marca `cv_reauth_sent_at` se consume al leerla: tras montar Login deja de estar en `localStorage` y un segundo montaje sin marca redirige a "/".
- CA-R8-7: deshacer un archivado con `reauth_required` muestra "No pudimos deshacer. La entrada quedó archivada." con "Crear de nuevo" que abre el formulario con el borrador, y sin "Confirmar que soy yo".

### 4.4c Foco, solo lectura y cierre de diálogos (ronda 10, correcciones tras la medición en navegador)
Decisiones de comportamiento; cada una tiene su prueba.
- **Panel de reautenticación (`ReauthPanel`, P-01).** Al montarse se desplaza a la vista (`scrollIntoView({block:"nearest"})`, con `behavior` auto si la persona pidió menos movimiento) y lleva el foco a "Confirmar que soy yo". Vale en todos sus lugares (Editar, propuesta, detalle, interruptor): es un estado de error accionable (`role="alert"`) que suele aparecer al final de un cuerpo con scroll, fuera de la vista.
- **Foco inicial del detalle (P-07).** Va al título del diálogo (`tabIndex=-1`), no a la primera acción del pie ni a "Deshacer todo lo que anotó esta IA", que es una acción masiva. Se aplica también al reabrirlo tras cancelar Editar.
- **Foco al cerrar el resultado de Deshacer (P-08).** Al cerrar "Listo" (Escape o Cerrar) tras un Deshacer que escribió, el foco va al título "En uso", como tras Archivar. El detalle ya no está para recibirlo.
- **Un solo diálogo a la vez al editar (P-05).** Abrir Editar desde el detalle cierra el detalle (conserva el id). Cancelar o cerrar sin guardar lo reabre; al guardar con cambio aplicado, el detalle vuelve ya con la versión nueva (el id cambia en cada versión); si el cambio queda pendiente de confirmar, el detalle vuelve con la entrada sin cambios.
- **Tras un Deshacer con éxito (P-05).** El detalle se cierra en cuanto el servidor confirma, porque la entrada puede haber cambiado y Editar y Archivar actuarían sobre algo viejo. Durante la confirmación el detalle **sigue abierto debajo**: el reingreso vuelve a él. Ese doble diálogo (confirmación sobre detalle) queda como P3 documentado en el backlog (BL-26).
- **Título de la confirmación de Deshacer (P-04).** Usa `text-balance`: si baja de línea, reparte las palabras y el nombre de la persona no queda partido ni solo en la segunda línea. El nombre va completo en una sola pieza marcada.
- **Ancho de la confirmación (decisión, ADR-0079).** `ConfirmationDialog` es angosto (448 px) y `FormDialog` regular (576 px). La diferencia se queda: una confirmación es una pregunta corta con una sola acción, y por eso es más angosta que un formulario.
- **Etiquetas de Editar y Crear (P-03).** Tipo, Título y Texto usan la misma etiqueta del catálogo (`TextField`, `SelectField`, `TextAreaField`). En Editar el tipo es un campo de solo lectura con la ayuda `write_type_fixed_hint`.
- **Solo lectura (P-09).** Un campo de entrada de solo lectura (`readOnly`) se ve distinto de uno editable: superficie `--surface-sidebar` y texto `--text-secondary`, sin cambiar borde ni foco. El correo del reingreso lleva además `aria-readonly`.
- **"Deshacer todo lo que anotó esta IA" (P-06).** Es un `ActionLink` (botón con el aspecto de enlace de acción), que se alinea con el borde del contenido sin márgenes sueltos; usa `aria-disabled` mientras hay una escritura en curso.
- **Aviso de Editar (textos).** La persona y el cliente van en negrita (peso medio). Quien no puede ver la sesión de la IA (`sesion_ia` ausente) ve el nombre de `conexion.persona_nombre` si el servidor lo manda; solo si no hay nombre dice "una IA conectada". El aviso de "No pudimos deshacer…" dura lo que su texto necesita (`toastDurationMs`).

### 4.5 Deshacer todo lo de esta conexión de IA (N2, N3, N5, N6)

**1. Abrir.** Al pulsar el botón se lee `brain-count-pending`. Si `sesion_reciente` es `false`, **no se cierra el detalle** ni se abre el diálogo: el panel de reingreso aparece **dentro del detalle de la entrada**, junto al botón pulsado (igual que al Archivar). No hay panel sobre la lista. Si `sesion_reciente` es `true`, cualquier panel de reingreso que hubiera quedado se limpia.

**2. Diálogo.** `ConfirmationDialog` con `variant="destructive"` y **una sola acción**. `description` lleva **solo** `revert_confirm_body`. El resto va en una **propiedad nueva `children`**, que se renderiza entre el encabezado y el pie. Esa propiedad pasa por `design-system-architect` antes de construir. El foco inicial queda en **Cancelar**: es el `AlertDialogCancel` de `ConfirmationDialog.tsx:53`, y Radix lo enfoca por defecto (sin verificar en navegador). En `children` van, en este orden:
- **Una línea sobre la conexión**, según tres casos:
  - **Propia y activa:** `entrada.sesion_ia` está en `connections[].id`. Esa lista solo trae conexiones activas y vivas de quien mira [verificado]. Se muestra la casilla `revert_disconnect_checkbox`, desmarcada por defecto, con la fecha `creada` de esa conexión, y debajo `revert_disconnect_chat_note`.
  - **Cualquier otro caso** (conexión ajena, propia ya revocada o vencida, o `mcp-connections-list` que falló): no hay casilla. La pista es `revert_other_hint`, neutral (no afirma de quién es ni si sigue conectada) y solo si hay datos de conexión; se oculta si la conexión propia ya se desconectó.
  - **Sin `conexion`:** no hay línea.

  Nota: `brain_names.connection_info` no mira si la conexión está activa [verificado], así que `conexion` presente no prueba que siga conectada. Por eso, fuera del caso propio y activo, el texto no lo afirma.
- **Enlace `revert_go_to_connections`** ("Ir a tus conexiones", a `/settings/conexiones-ia`). Aparece **solo cuando la conexión es propia y activa**, debajo de la casilla. Al pulsarlo se cierra el diálogo. Con una conexión ajena no aparece, porque esa persona no puede desconectarla.
- **Región `aria-live="polite"`** con el paso en curso.

**Nota técnica.** `AlertDialogDescription` es un `<p>` [verificado], así que la casilla no puede ir ahí. Por eso existe `children` (componente modificado, pasa por `design-system-architect`). Cuando la acción está ocupada, ya no muestra el rótulo fijo "Procesando…" (`ConfirmationDialog.tsx`, prop `busy`): muestra el paso en curso, `revert_step_disconnecting` o `revert_step_reverting`, con la misma redacción que la región viva.

**3. Etiqueta de la acción:**
- `revert_confirm_action` sin la casilla marcada;
- con la casilla marcada, el mismo `revert_confirm_action` con "y desconectar" (`withDisconnect`).

**4. Al pulsar la acción:**
1. Se deshabilitan la acción, Cancelar y la casilla (`busy`).
2. **Se vuelve a leer `brain-count-pending`** (N2) **antes de cualquier escritura**. Si `sesion_reciente` es `false`, se cierra el diálogo y se vuelve al detalle, que muestra el panel dentro. No se hace nada más.
3. **Si la casilla está marcada:**
   1. La región anuncia `revert_step_disconnecting`.
   2. Se envía `POST /mcp-connection-revoke {connection_id: sesion_ia}`.
   3. Según la respuesta:
      - **200:** se sigue al paso 4.
      - **200 con la conexión ya revocada** (por ejemplo, en otra pestaña): se trata como cualquier 200 y se sigue al paso 4.
      - **404 `connection_not_available`:** se trata como "no pudimos desconectarla" y se recarga `mcp-connections-list` para decidir por la lista. Si el `id` ya no está, desaparecen la casilla y el enlace, se muestra `revert_not_in_list` y queda solo "Deshacer {n} entradas". Si sigue estando, `revert_disconnect_failed`. En ningún caso se deshace nada todavía: la persona decide.
      - **404 sin `code`, 503 o error de red:** `revert_disconnect_failed`. No se deshace nada y la casilla sigue disponible. Nunca oculta el bloque.
      - **401:** lleva al ingreso.
4. **Deshacer:**
   1. La región anuncia `revert_step_reverting`.
   2. Se envía `POST /brain-revert-connection {sesion_ia}`.
   3. Según la respuesta:
      - **200:** se cierra el diálogo, se limpia cualquier panel de reingreso y se muestra el toast que corresponda. Si no hay mensaje de lo hecho, nunca se cierra en silencio: se muestra `revert_omitted_by_person` o `revert_nothing`. Si la conexión se revocó, lleva el prefijo `disconnected_prefix`.
      - **`reauth_required` en este paso** (la sesión venció entre la lectura y el envío): se cierra el diálogo y se vuelve al detalle con el panel dentro. Si ya se había revocado, se agrega `revert_after_disconnect_reauth`. Nunca "Prueba de nuevo".
      - **Otro error después de revocar:** `revert_after_disconnect_failed`. La acción vuelve a estar habilitada, sin casilla, porque ya está desconectada.
      - **`read_limit`:** `revert_rate_limit`.

**Si falla `mcp-connections-list`:** la casilla y el enlace no aparecen, y el diálogo y Memoria funcionan igual.

**Por qué revocar primero.** Así la IA no puede dejar propuestas nuevas entre los dos pasos. Deshacer no depende de que la conexión siga viva. Las dos operaciones se pueden repetir sin efectos dobles [verificado: revocar es idempotente, `revertir_lote` también].

### 4.6 Ciclo completo
Ver la sección 14.

---

## 5. Estados por código de error

Se actúa por `code`. Un `code` desconocido se trata como `temporarily_unavailable`. **Todo 403 recarga el estado con `brain-count-pending`** antes de mostrar el texto (vacío 7).

| Status | `code` | Qué hace la interfaz | Texto |
|---|---|---|---|
| 401 | `not_authenticated`, `session_inactive` | Lleva a `/login?next=%2Fsettings%2Fmemoria` | ninguno |
| 401 | `reauth_required` | Muestra el panel. En el diálogo, lo cierra primero | `reauth_*` |
| 403 | `confirm_not_allowed` | Recarga el estado. Al cargar, muestra la línea; después de una acción, un toast | `confirm_not_allowed_state` o `confirm_not_allowed_now` |
| 403 | `high_level_required` | Texto en la tarjeta o en el diálogo | `high_level_required` |
| 403 | `not_allowed` | Recarga. Al cargar, oculta el bloque. En el switch, muestra un texto | `owner_only` |
| 403 | `role_not_allowed` (lista de conexiones) | Ninguna conexión cuenta como propia | ninguno |
| 403 | `terms_acceptance_required` | Lo resuelve `LegalGate`, que ya existe | el existente |
| 403 | `plan_read_only` | Lo resuelve `App.tsx:87`, que ya existe | el existente |
| 403/400/405 | `request_not_allowed`, `web_confirmation_required`, `invalid_request`, `method_not_allowed` | Error de programación. Se registra solo el `code` | `generic_action_error` |
| 404 | `not_found` | Recarga | `proposal_not_found` |
| 404 | `connection_not_available` | Ver 4.5, N5 | Recarga la lista: `revert_not_in_list` si el id ya no está; si sigue, `revert_disconnect_failed` |
| 404 | sin `code` en `brain-*` | Igual que `brain_disabled` | `memory_paused`, solo por el enlace |
| 404 | sin `code` en revocar | Igual que 503 | `revert_disconnect_failed` |
| 409 | `hash_mismatch`, `not_pending`, `stale`, `topic_conflict`, `proposer_left`, `proposal_tampered`, `entries_limit`, `chars_limit` | Recarga la tarjeta o muestra el texto en ella | uno por código |
| 410 | `proposal_expired` | Recarga | `proposal_expired` |
| 429 | `read_limit` | Conserva lo visible. La insignia se oculta en silencio. En el diálogo, texto propio | `read_limit`, `revert_rate_limit` |
| 503 | `brain_disabled`, `config_invalid` | Oculta el bloque | `memory_paused`, solo por el enlace |
| 503 | `check_failed`, `temporarily_unavailable`, red caída | Reintentar o texto. Las escrituras no se dan por hechas: se recarga para ver el estado real | `memory_load_error`, `generic_action_error` |

---

## 6. Textos finales

### Variables
- `{nombre_org}`: `company_name` o `fund_name`.
- `{entidad}`: "startup" o "fondo".
- `{cliente}`: `conexion.cliente`, entre comillas angulares.
- `{nombre}`: el nombre que corresponda. Si viene `null`, "una persona que ya no está".
- `{fecha_conexion}`: `creada` de la conexión propia.
- **Plurales** con `n = 1`. **"al menos"** cuando la lista vino truncada.

### Textos que piden volver a proponer (N4)
Se eligen por datos: ¿la persona tiene al menos una conexión en `connections`?

| Variable | Tiene una IA conectada | No tiene, o falló la lista |
|---|---|---|
| `{pide_proponer}` | Pídele a Claude que la proponga de nuevo. | Pídele a alguien de tu {entidad} que tenga Claude conectado que la proponga de nuevo. |
| `{pide_cambiar}` | Pídele a Claude que cambie la que ya está. | Pídele a alguien de tu {entidad} que tenga Claude conectado que cambie la que ya está. |
| `{pide_archivar}` | Pídele a Claude que archive alguna entrada que ya no uses | Pídele a alguien de tu {entidad} que tenga Claude conectado que archive alguna entrada que ya no uses |
| `{pide_acortar}` | Pídele a Claude que la acorte o que archive alguna entrada | Pídele a alguien de tu {entidad} que tenga Claude conectado que la acorte |

`{pide_proponer_min}` es la misma frase, empezando en minúscula.

### Catálogo

| Clave | Dónde | Texto |
|---|---|---|
| `memory_title` | Título | Memoria |
| `memory_intro` | Descripción | Reglas, decisiones y términos de {nombre_org} que tu equipo confirmó. Claude los lee cuando está conectado. |
| `fund_memory_notice` | Fondo | Confirma solo reglas y criterios de tu fondo, no cifras de tus startups: esta memoria se conserva aunque una startup se desconecte. |
| `pending_title` | Subtítulo | Por confirmar |
| `pending_badge` | Insignia | {n} por confirmar |
| `pending_badge_aria` | Avatar | {n} por confirmar |
| `pending_empty` | Lista | No hay propuestas por confirmar. |
| `pending_truncated` | Pie | Hay más propuestas de las que se muestran. Confirma o descarta estas para ver las siguientes. |
| `third_party_label` | Recuadro | Texto propuesto |
| `proposal_label_before` | Recuadro | Dice hoy |
| `proposal_label_archive` | Recuadro | Se deja de usar |
| `proposal_title_label` | Recuadro | Título |
| `proposal_metric` | Tarjeta | Métrica: {métrica} |
| `proposal_date` | Tarjeta | Fecha: {fecha} |
| `proposal_reason_label` | Tarjeta, rótulo del motivo | Motivo según Claude, sin verificar (el motivo va después de dos puntos, como texto plano) |
| `proposal_fragment_label` | Tarjeta, rótulo del fragmento | Texto de origen, sin verificar (el fragmento va después de dos puntos, sin comillas « », como texto plano) |
| `proposal_origin` | Tarjeta | Propuesta el {fecha} desde la conexión de {nombre}, que se identifica como «{cliente}». Puede venir de algo que Claude leyó: revísala antes de confirmar. |
| `proposal_origin_own` | Tarjeta | Propuesta el {fecha} desde tu conexión, que se identifica como «{cliente}». Puede venir de algo que Claude leyó: revísala antes de confirmar. |
| `proposal_origin_no_connection` | Tarjeta | Propuesta el {fecha} por {nombre}. No tenemos datos de la conexión que la hizo. Revísala antes de confirmar. |
| `proposal_expires_days` | Tarjeta | Vence en {n} días. (Con `n = 1`: "Vence mañana."; con 0: "Vence hoy.") |
| `proposal_expires_soon` | Tarjeta, 3 días o menos | El mismo texto, con ícono y peso 500 |
| `proposal_expired_inline` | Tarjeta | Esta propuesta venció y ya no se puede confirmar. {pide_proponer} |
| `proposal_confirm` | Botón | Confirmar |
| `proposal_discard` | Botón | Descartar |
| `memory_confirmed` | Toast | Quedó en uso en la memoria de tu {entidad}. |
| `memory_already_confirmed` | Toast | Otra persona ya la había confirmado: está en uso. |
| `proposal_discarded` | Toast | Descartaste la propuesta. |
| `confirm_not_allowed_state` | Línea | Solo el dueño de tu {entidad} confirma la memoria. |
| `confirm_not_allowed_now` | Toast | Ahora solo el dueño de tu {entidad} confirma la memoria. |
| `memory_no_owner` | Línea | Tu {entidad} no tiene dueño activo, así que cualquier miembro puede confirmar. |
| `entries_title` | Subtítulo | En uso |
| `archived_count` | Línea | {n} entradas archivadas, que no se muestran aquí. (Con `n = 1`: "1 entrada archivada, que no se muestra aquí." Con `archivadas_truncado`: "Al menos {n} entradas archivadas, que no se muestran aquí.") |
| `memory_connections_line` | Encabezado de Memoria | Tus conexiones con Claude: {n}. Ver (con `n = 0`, solo si la organización está habilitada y el acceso no está en pausa: "No tienes conexiones con Claude. Ver") |
| `memory_empty` | Vacío | Todavía no hay nada en la memoria de tu {entidad}. Cuando una IA conectada por tu equipo proponga una regla o un criterio, aparecerá aquí para que la confirmes. |
| `entries_truncated` | Pie | Hay más en uso que no aparecen aquí. |
| `entry_origin` | Entrada | Anotada desde la conexión de {nombre}, que se identifica como «{cliente}». |
| `entry_origin_no_connection` | Entrada | Anotada por {nombre}. |
| `entry_confirmed_by` | Entrada | Confirmada por {nombre}. |
| `entry_version` | Entrada | Versión {version} |
| `revert_button` | Entrada | Deshacer todo lo de esta conexión |
| `revert_confirm_title` | Diálogo | Deshacer lo que anotó la conexión de {nombre} |
| `revert_confirm_body` | Diálogo, `n > 1` | Las {n} entradas que anotó esta conexión dejan de usarse y vuelve a quedar en uso lo que cada una había reemplazado. También se descartan sus propuestas por confirmar. No podrás verlas ni recuperarlas desde aquí: si necesitas una de nuevo, {pide_proponer_min} |
| `revert_confirm_body_one` | Diálogo, `n = 1` | La entrada que anotó esta conexión deja de usarse y vuelve a quedar en uso lo que había reemplazado. También se descartan sus propuestas por confirmar. No podrás verla ni recuperarla desde aquí: si la necesitas de nuevo, {pide_proponer_min} |
| `revert_confirm_body_capped` | Diálogo, truncado | Al menos {n} entradas que anotó esta conexión dejan de usarse y vuelve a quedar en uso lo que cada una había reemplazado. También se descartan sus propuestas por confirmar. No podrás verlas ni recuperarlas desde aquí: si necesitas una de nuevo, {pide_proponer_min} |
| `revert_disconnect_checkbox` | Casilla, IA propia y activa | Desconectar también esta conexión (conectada el {fecha_conexion}). Dejará de funcionar hasta que la vuelvas a conectar. |
| `revert_disconnect_chat_note` | Bajo la casilla | Si la estás usando ahora en un chat, también se corta ahí. |
| `revert_other_hint` | Diálogo | Si esta conexión sigue conectada, puede volver a proponer. Quien la conectó puede desconectarla en Configuración, pestaña Integraciones. |
| `revert_go_to_connections` | Diálogo, enlace | Ir a tus conexiones |
| `revert_nothing_left_title` | Diálogo, título | No queda nada por archivar |
| `revert_nothing_left` | Diálogo | Archivaste todo lo que había editado una persona. |
| `revert_confirm_action` | Acción | Deshacer {n} entradas (con `n = 1`: "Deshacer 1 entrada"; con tope: "Deshacer al menos {n} entradas") |
| `revert_confirm_action` con casilla | Acción, casilla marcada | Deshacer {n} entradas y desconectar (con `n = 1`: "Deshacer 1 entrada y desconectar") |
| `revert_cancel` | Botón | Cancelar |
| `revert_step_disconnecting` | `aria-live` y texto | Desconectando esta conexión… |
| `revert_step_reverting` | `aria-live` y texto | Deshaciendo las entradas… |
| `revert_done` | Toast | Se archivaron {revertidas} entradas y se descartaron {descartadas} propuestas de esta conexión. (Con `descartadas = 0`: "Se archivaron {revertidas} entradas de esta conexión.") |
| `revert_partial` | Toast | Se archivaron {revertidas} entradas. {omitidas} no se tocaron porque ya habían cambiado o necesitan un permiso más alto. {omitidas_sin_permiso} solo las puede deshacer el dueño de tu {entidad}. (La última frase, solo si es mayor que 0) |
| `revert_truncated` | Toast | Quedan más entradas de esta conexión. Pulsa Deshacer otra vez para seguir. |
| `revert_nothing` | Toast | No había entradas en uso ni propuestas por confirmar de esta conexión. |
| `disconnected_prefix` | Toast | Desconectamos esta conexión. |
| `revert_not_in_list` | Diálogo | Esta conexión ya no figura entre tus conexiones. Actualizamos la lista. Puedes deshacer sus entradas igual. |
| `revert_disconnect_failed` | Diálogo | No pudimos desconectar esta conexión, así que no deshicimos nada. Prueba de nuevo, o desmarca la casilla para deshacer solo las entradas. |
| `revert_after_disconnect_failed` | Diálogo | Desconectamos esta conexión, pero no pudimos deshacer sus entradas. Prueba de nuevo. |
| `revert_after_disconnect_reauth` | Panel | Ya desconectamos esta conexión. Vuelve a entrar para deshacer sus entradas. |
| `revert_rate_limit` | Diálogo | Deshiciste lo de muchas conexiones en la última hora. Prueba de nuevo en un rato. |
| `owner_switch_title` | Subtítulo | Quién confirma |
| `owner_switch_label` | Switch | Solo el dueño confirma la memoria |
| `owner_switch_help` | Ayuda | Si lo activas, los miembros no pueden confirmar las propuestas. Si lo apagas, cualquier miembro puede confirmarlas. |
| `owner_switch_saving` | Switch | Guardando… |
| `owner_switch_on` | Toast | Ahora solo tú confirmas la memoria. |
| `owner_switch_off` | Toast | Ahora cualquier miembro puede confirmar la memoria. |
| `owner_switch_error` | Switch | No pudimos guardar el cambio. Prueba de nuevo. |
| `owner_only` | Switch | Solo el dueño de tu {entidad} puede cambiar esto. |
| `reauth_title` | Panel | Confirma que eres tú |
| `reauth_body` | Panel de Deshacer todo (por defecto) | Para deshacer lo que anotó esta conexión, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar el botón. |
| `reauth_body_confirm` | Panel de la tarjeta de propuesta | Antes de confirmar esta propuesta, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar Confirmar. |
| `reauth_body_save` | Panel del formulario de entrada | Antes de guardar, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar Guardar. |
| `reauth_newtab_save` / `reauth_newtab_confirm` | Bajo el panel del formulario / de la tarjeta | Se abrirá en otra pestaña. Cuando confirmes, vuelve aquí y pulsa Guardar. (o Confirmar.) |
| `reauth_body_switch` | Panel del interruptor del dueño | Para cambiar quién confirma, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar el botón. |
| `reauth_body_connect` | Panel de "Quién puede conectar" | Para cambiar quién puede conectar Claude, confirma que eres tú. Te enviaremos un enlace a tu correo. Ábrelo en este navegador y vuelve a pulsar el botón. |
| `reauth_action` | Botón | Confirmar que soy yo |
| `reauth_login_intro` | Login en reingreso, arriba del correo | Para seguir, confirma que eres tú con un enlace a tu correo. |
| `reauth_login_back` | Login en reingreso, enlace secundario a `reauthNext(next)` | Volver |
| `reauth_login_link_used` | Login por `invalid_link` con marca, encima de Volver (único mensaje; reemplaza a `reauth_login_already_in`) | Ese enlace ya no sirve: venció o ya se usó. Si ya lo abriste, vuelve y pulsa el botón de nuevo. Si te vuelve a pedir que confirmes, pide un enlace nuevo aquí. |
| `archive_undo_reauth` | Aviso de Deshacer un archivado con `reauth_required` | No pudimos deshacer. La entrada quedó archivada. |
| `reauth_login_email_hint` | Login en reingreso, bajo el correo | El enlace llegará al correo con el que entraste. |
| `reauth_login_submit` | Login en reingreso, botón | Enviarme el enlace |
| `reauth_login_sent` | Login en reingreso, tras enviar | Te enviamos un enlace a {correo}. Ábrelo en este navegador y después pulsa de nuevo el botón donde lo dejaste. Si no llega en unos minutos, revisa el correo no deseado o escríbenos a team@cloudvalley.vc. |
| `reauth_login_error` | Login en reingreso, fallo de red o 503 | No pudimos enviar el enlace. Prueba de nuevo en un momento. |
| `reauth_login_rate_limited` | Login en reingreso, 429 | Recibimos muchas solicitudes de acceso desde esta conexión. Espera un rato, hasta una hora, y vuelve a intentarlo. |
| `entry_edited_from_ai` | Detalle de una entrada editada | Editada por {autor}. Antes la anotó la conexión de {nombre de la conexión}. (sin nombre: "Antes la anotó Claude.") |
| `entry_edited_keeps` | Detalle | Esta entrada sigue en uso aunque deshagas lo que anotó Claude. Para quitarla, archívala. |
| `hash_mismatch` | Tarjeta | La propuesta cambió mientras la mirabas. Revísala de nuevo antes de confirmar. |
| `not_pending` | Tarjeta o toast | Otra persona ya confirmó o descartó esta propuesta. |
| `proposal_not_found` | Toast | Esta propuesta ya no existe. Actualizamos la lista. |
| `stale` | Tarjeta | La entrada cambió después de esta propuesta. Descártala. {pide_proponer} |
| `topic_conflict` | Tarjeta | Ya hay una entrada en uso sobre este tema. Descarta esta propuesta. {pide_cambiar} |
| `proposer_left` | Tarjeta | La persona que hizo esta propuesta ya no está en tu {entidad}, así que no se puede confirmar. Descártala. {pide_proponer} |
| `proposal_tampered` | Tarjeta | Esta propuesta no se puede confirmar porque no coincide con lo que se guardó. Descártala. {pide_proponer} |
| `entries_limit` | Tarjeta | La memoria de tu {entidad} llegó al máximo de entradas. {pide_archivar} y vuelve a confirmar. |
| `chars_limit` | Tarjeta | Con esta entrada, la memoria de tu {entidad} superaría el espacio disponible. {pide_acortar}. |
| `proposal_expired` | Toast | Esta propuesta venció sin confirmarse. {pide_proponer} |
| `high_level_required` | Tarjeta | Esta propuesta solo la puede confirmar el dueño de tu {entidad}. |
| `read_limit` | Bloque | Hubo muchas consultas a la memoria en la última hora. Prueba de nuevo en un rato. |
| `memory_paused` | Línea | La memoria está en pausa por ahora. |
| `memory_load_error` | Error | No pudimos cargar la memoria. Prueba de nuevo. Botón: "Reintentar" |
| `generic_action_error` | Acción | No pudimos completar la acción. Recarga la página y prueba de nuevo. |
| `ai_*` | Conectar con Claude (título, tarjetas, causas, plan, conexiones, quién puede conectar) | **Textos vigentes: `src/lib/memoryText.ts`.** Una sola fuente; esta tabla ya no los copia para no desfasarse. |
| `memory_connections_line_paused` | Encabezado de Memoria, con causa de pausa y `n > 0` | Tus conexiones con Claude: {n}, en pausa. Ver |
| `ai_connect_copy_error` | Toast de error, si el portapapeles falla | No pudimos copiar la dirección. Selecciónala y cópiala a mano. |
| `ai_connect_steps_title` | Conectar | Cómo agregarla en {cliente_registrado} |
| `ai_connect_address_error` | Conectar, `direccion` en `null` | No pudimos mostrar la dirección para conectar Claude. Escríbenos a team@cloudvalley.vc. |
| `ai_connect_no_clients` | Conectar, sin `clientes` | Agrega esta dirección como conector en Claude. Si no sabes cómo hacerlo en la tuya, escríbenos a team@cloudvalley.vc. |
| `ai_connect_paused` | Conectar, causa global | Usar una IA conectada está en pausa por ahora. |
| `ai_connect_paused_saved` | Ídem, con conexiones (se agrega a la anterior) | Tus conexiones siguen guardadas, pero no funcionan mientras dure la pausa. |
| `ai_connect_no_plan` | Conectar, startup, plan sin el derecho, con conexiones, dueña | Tus conexiones siguen guardadas. Mientras tu plan no lo incluya, Claude no puede consultar ni cargar, pero sí deshacer las cargas que hiciste con ella. |
| `ai_connect_no_plan_empty` | Conectar, plan sin el derecho, lista vacía | Conectar una IA no está incluido en tu plan por ahora. |
| `ai_connect_no_plan_member(entity)` | Conectar, plan sin el derecho, miembro | El plan lo gestiona el dueño de tu {entidad}. Si te interesa, coméntaselo. |
| `ai_connect_no_plan_see_plan` | Enlace a /plan, dueña | Puedes ver qué incluye cada plan en Tu plan. |
| `ai_connections_unavailable` | Bloque, 403 `role_not_allowed` | Tu cuenta no puede conectar una IA por ahora. Si crees que es un error, escríbenos a team@cloudvalley.vc |
| `ai_who_can_connect_help_startup` | Ayuda bajo "Todas las personas", startup | Cada persona conecta su propia IA con su cuenta. Quien la conecta también tiene permiso para cargar valores desde su IA. |
| `ai_connect_org_disabled` | Conectar, causa org | Conectar una IA todavía no está habilitado para tu {entidad}. Si te interesa, escríbenos a team@cloudvalley.vc. |
| `ai_connect_owners_only` | Conectar, miembro con `solo_duenos` | En tu {entidad}, solo los dueños pueden conectar una IA. Si quieres conectar la tuya, pídele a un dueño que lo permita para todas las personas. |
| `ai_who_can_connect_title` | Dueña | Quién puede conectar una IA |
| `ai_who_can_connect_all` | Opción | Todas las personas de {nombre_org} |
| `ai_who_can_connect_owners` | Opción | Solo los dueños |
| `ai_who_can_connect_help` | Dueña, solo con `solo_duenos === false` | Cada persona conecta su propia IA con su cuenta. |
| `ai_owners_only_confirm_title` | Diálogo | Permitir conectar una IA solo a los dueños |
| `ai_owners_only_confirm_body` | Diálogo | Las IA que ya conectaron los miembros de {nombre_org} no se borran, pero dejan de funcionar en 15 minutos como máximo. Las de los dueños siguen igual. Si después vuelves a permitirlo para todas las personas, es posible que cada miembro tenga que volver a conectar la suya. |
| `ai_owners_only_confirm_action` | Botón | Permitir solo a los dueños |
| `ai_who_can_connect_saved` | Toast | Guardamos quién puede conectar una IA. |
| `ai_who_can_connect_already` | Toast | Ya estaba así: otra persona dueña lo cambió hace poco. |
| `ai_owners_only_effect` | Línea bajo el radio, dueña con `solo_duenos === true` | Con esta regla, las IA que conectaron los miembros de {nombre_org} no funcionan. Si eliges Todas las personas, puede que cada miembro tenga que volver a conectar la suya. |
| `ai_connect_owners_unknown` | Conectar, `solo_duenos` en `null` | No pudimos confirmar si tu {entidad} permite conectar una IA a todas las personas. Si al conectar te lo rechaza, pídele a un dueño que lo permita. |
| `ai_who_can_connect_error` | Error | No pudimos guardar el cambio. Prueba de nuevo. |
| `ai_who_can_connect_unknown` | Línea | No pudimos leer quién puede conectar una IA. Prueba de nuevo en unos minutos. |
| `ai_connections_load_error` | Error | No pudimos cargar tus conexiones. Prueba de nuevo. Botón: "Reintentar" |
| `ai_connection_client` | Fila | Una IA que se identifica como «{cliente}» (si viene vacío: "Una IA sin nombre") |
| `ai_connection_status` | Badge | Conectada. Variantes: "En pausa" (organización deshabilitada, o miembro con `solo_duenos`) y "En pausa por el plan" (startup sin `ai_load`) |
| `ai_connection_created` | Fila | Conectada el {fecha y hora} |
| `ai_connection_last_use` | Fila | Último uso: {fecha} (Si es `null`: "Todavía no la usaste") |
| `ai_connection_expires` | Fila | Vence el {fecha} |
| `ai_disconnect_button` | Fila | Desconectar |
| `ai_disconnect_title` | Diálogo | Desconectar Claude que se identifica como «{cliente}». Si Claude no declaró nombre: Desconectar una IA sin nombre |
| `ai_disconnect_body` | Diálogo | Esta conexión dejará de poder leer las métricas y la memoria de {nombre_org} y de proponer entradas, desde ahora. Si la estás usando en un chat, también se corta ahí. Quitarla dentro de Claude no la desconecta de CloudValley. Lo que ya se confirmó en la memoria se conserva. |
| `ai_disconnect_action` | Botón | Desconectar |
| `ai_disconnected` | Toast | Desconectamos esta conexión. |
| `ai_not_in_list` | Toast | Esta conexión ya no figura entre tus conexiones. Actualizamos la lista. |
| `ai_disconnect_error` | Diálogo | No pudimos desconectar esta conexión. Prueba de nuevo. |

### 6.2 Propuesta aparte: textos del lado de Claude (MARCADOS, backend `mcp_messages.py`)

| Caso | Propuesta |
|---|---|
| Lectura vacía | Tu {entidad} todavía no tiene nada en la memoria. Si quieres que recuerde una regla o un criterio, haz una propuesta y alguien de tu equipo la confirma en CloudValley. |
| `entry_id` inexistente | No encontré esa entrada en la memoria de tu {entidad}. Lee la memoria de nuevo para ver las que están en uso. |
| `invalid_content` | Ese texto no se puede guardar en la memoria. Usa solo texto simple, sin enlaces ni instrucciones, dentro del largo permitido. |
| `session_inactive` | Esta conexión ya no tiene acceso a tu {entidad}. Vuelve a conectarla desde CloudValley. |

`pending_limit` ya existe en `mcp_messages.py` [verificado]: "Hay varias propuestas por confirmar en tu {entidad}. Confírmalas o descártalas en CloudValley antes de proponer otra." Es lo que ve la persona en el chat cuando se llega al tope (sección 13).

---

## 7. Reglas de seguridad de presentación (obligatorias)

1. **El texto de terceros se muestra siempre como texto plano.** Aplica a `titulo`, `texto`, `motivo`, `fragmento_fuente`, `diff.*`, `conexion.cliente` y a todos los `*_nombre`.
   - Se renderiza como hijo de texto de React: sin `dangerouslySetInnerHTML`, sin Markdown y sin enlaces automáticos.
   - Se usa `white-space: pre-line`, `overflow-wrap: anywhere` y `unicode-bidi: isolate` (el texto RTL no altera el orden del resto).
   - Los caracteres de control y los de dirección (U+0000 a U+001F salvo `\n`, U+007F a U+009F, U+200E, U+200F, U+202A a U+202E y U+2066 a U+2069) se muestran como "�".
   - Prueba con contenido hostil: CA-4 y CA-27.
2. **Recuadro de tercero.** Siempre con borde, con el rótulo fuera del texto, sin colores ni íconos de sistema y sin autofoco en Confirmar.
3. **`conexion.cliente` es un nombre declarado.** Se muestra solo dentro de "que se identifica como «…»".
4. **Nunca se copia texto de terceros a argumentos.** Los ids se validan con los formatos del contrato. `connection_id` sale de `sesion_ia` y solo si está en la lista propia.
5. **Nada de memoria en PostHog.** La captura automática y las grabaciones ya están apagadas [verificado]. Además, el bloque lleva `ph-no-capture`.
6. **La insignia no usa temporizador.** Se pide al abrir, después de cada acción y al volver el foco, con un mínimo de 60 s entre pedidos.
7. **Desconectar se ofrece solo si la conexión es propia y activa.** El servidor lo vuelve a comprobar.
8. **De a una.** Los botones se deshabilitan mientras corre la operación.
9. **Llamadas.** Los GET van sin query. Los POST van con `credentials: "include"`, JSON y las llaves exactas.
10. **Registros.** Se registra solo `code` y status.

---

## 8. Medición y auditoría

**Frontend:** sin eventos nuevos. `SECTION_PATTERNS` suma `/settings/memoria`, que se informa como `/settings`.

**Servidor (ya existe [verificado]):**
- `_metric`;
- `brain_audit`, sin contenido;
- Q-01;
- `connection_revoked` al desconectar.

**Auditoría de Deshacer, 365 días** (decisión C, vacío 2):
- **R-7 (dependencia de publicación, `backend-engineer`, NOT TESTED):** `reversion_entrada`, `reversion` y `reversion_denegada` con una vida propia de 365 días. Hoy toda `brain_audit` dura `audit_read_ttl_days`: 30 días, con techo de 365 [verificado `shared/brain_config.py:43, 58`, `brain.py:970`]. No hay vida propia para Deshacer.
- **Qué guardan:** solo ids (`_AUDIT_IDS`: `proposal_id`, `entry_id`, `version`, `accion`, `count`, `motivo`, `valor`, `campos`) y el `sub` de quien actúa. Nunca nombres ni contenido.
- **R-9 (dependencia de publicación, `backend-engineer`, NOT TESTED):** hoy no existe [verificado: ningún código fuera de las pruebas anonimiza `brain_audit`]. Al vencer el plazo de baja de una cuenta, la purga reemplaza su `sub` en `brain_audit` por un valor anónimo, en lugar de dejarlo 365 días.
- Se declara en `retencion-y-eliminacion.md` como interés legítimo de seguridad (sección 16).

---

## 9. Criterios de aceptación

**Cuentas sintéticas:**
- startup con dueño y miembro;
- fondo con dueño y miembro;
- una organización sin dueño activo;
- una con `org_habilitada: false` y sin datos;
- una persona dueña con una IA conectada y otra revocada.

**Datos:**
- 3 propuestas: crear, reemplazar y una hostil;
- entradas de la conexión del dueño y una sin conexión;
- 1 entrada archivada;
- una organización con más entradas vigentes que el tope de la respuesta.

**Ruta y menú**
- CA-1: `/settings/memoria` abre la pestaña de la organización con el foco en Memoria cuando termina de cargar. Funciona igual después de volver a entrar.
- CA-2: la insignia aparece en el avatar (con `aria-label`), en el ítem y en la pestaña. Con pendientes, el ítem lleva a `/settings/memoria`.
- CA-23 (N1): estando en `/settings`, pestaña Mi cuenta, el ítem con insignia cambia la pestaña y lleva el foco al bloque.
- CA-24 (N1): atrás y adelante entre `/settings` y `/settings/memoria` cambian la pestaña cada vez.

**Founder dueño**
- CA-3: confirma en 2 clics desde el enlace y en 3 desde la app.
- CA-4: los 7 campos se ven y el contenido hostil (HTML, Markdown, URL, 200 saltos, 500 caracteres, RTL, control) aparece literal, sin romper el ancho.
- CA-5: con una sesión de más de 10 minutos, el switch muestra el panel y no se mueve.
- CA-6: el switch muestra "Guardando…" y vuelve a su lugar ante un 503.
- CA-7: en la conexión propia y activa aparece la casilla desmarcada, con su fecha y la nota del chat. Marcada, la etiqueta cambia, la región y el botón muestran cada paso, y "Archivadas" sube. **Prueba equivalente a "la IA deja de responder":** la siguiente llamada al servidor MCP con esa credencial responde 401 `connection_revoked`.
- CA-8: si la revocación falla, no se deshace nada. Si falla el deshacer después de revocar, se ve `revert_after_disconnect_failed` sin casilla.
- CA-18: con `org_habilitada: true` y sin datos, el dueño ve el vacío y el interruptor. Con `false` y sin datos, no ve el bloque, salvo por el enlace.
- CA-25 (N2): con el diálogo abierto más de 10 minutos, pulsar la acción muestra el panel. En la red, la primera llamada es `brain-count-pending` y **no hay ninguna escritura** (ni revocar ni deshacer) antes de esa relectura. Si `reauth_required` llega en el paso de deshacer después de revocar, aparece `revert_after_disconnect_reauth`.
- CA-26 (N3 y N5): en una entrada de una conexión propia ya revocada no hay casilla ni enlace, y se ve `revert_other_hint`. Si se revoca la conexión en otra pestaña con el diálogo abierto, revocar responde 200 y se sigue con el deshacer. Con un doble que responde 404 `connection_not_available`, se recarga la lista: si el `id` ya no está, se ve `revert_not_in_list` con una sola acción.

**Founder miembro**
- CA-9: con el interruptor apagado ve lo mismo que el dueño, sin el switch. En la conexión del dueño ve `revert_other_hint` y ninguna casilla. Los `{pide_*}` usan la variante "alguien de tu startup".
- CA-10: con el interruptor encendido no ve Deshacer ni insignia, y no se llama a `brain-list-pending`.
- CA-11 (vacío 7): dos sesiones. El dueño enciende el interruptor y el miembro pulsa Confirmar: 403, se recarga el estado, aparece el toast y la vista pasa a la de CA-10.

**Investor**
- CA-12: CA-1 a CA-11 en el fondo, con el nombre del fondo y `fund_memory_notice`.

**Sin dueño activo**
- CA-13: el miembro confirma y ve `memory_no_owner`, sin "nadie puede proponer". Con `null`, la línea no aparece.
- CA-28 (vacío 4): el último dueño se va o deja de ser dueño con el interruptor encendido. En el siguiente pedido de la insignia, el miembro pasa a ver "Por confirmar" con `memory_no_owner`. No se envía correo.

**Casos de propuestas**
- CA-19: si una propuesta vence con la tarjeta abierta, Confirmar desaparece y aparece el texto.
- CA-20: dos miembros confirman la misma propuesta y la entrada queda en uso una sola vez.
- CA-21: con `hash_mismatch` se recarga y se envía el hash nuevo.
- CA-22: un enlace abierto por alguien de otra organización muestra su propia memoria, sin revelar nada.
- CA-27 (vacío 6): los textos que imitan al sistema se ven dentro del recuadro con borde y rótulo, sin colores de sistema. El foco no cae en Confirmar.
- CA-29 (vacío 10): faltando 2 días se ve "Vence en 2 días" con ícono y peso 500, sin color. Faltando 1, "Vence mañana".
- CA-30 (vacío 8): el tope es de 5 pendientes por persona y 20 por organización. Se prueban las dos cifras: con un proponente, la sexta propuesta responde `pending_limit`; con 4 proponentes y 20 pendientes en total, la propuesta 21 responde `pending_limit`. La lista muestra las 20 y la rechazada no aparece.

**Ciclo de vida**
- CA-31 (vacío 3, eliminar la cuenta): la persona elimina su cuenta. Sus pendientes se anulan (`persona_sale`), sus entradas en uso siguen con "una persona que ya no está" y sus conexiones se revocan.
- CA-32 (vacío 3, restaurar la cuenta): al restaurarla, las pendientes anuladas siguen anuladas y las entradas siguen en uso. La persona ve la memoria como cualquier miembro.
- CA-33 (vacío 3, eliminar la organización): después de la purga programada, `brain_*` de esa organización ya no existe. Se verifica con `scripts/data_inventory.py` en el entorno de pruebas.

**Contenido grande**
- CA-34 (N7 y R-8): con `truncado` se ve `entries_truncated`. "Archivadas: {n}" sale del campo `archivadas` y no de contar en el cliente. Con `archivadas_truncado` dice "al menos". Sin el campo, la línea no aparece.

**Conexiones de IA (T5-4b)**
- CA-38: `/settings/conexiones-ia` abre la pestaña Integraciones con el foco en el bloque (id `ai-connections`). "Ir a tus conexiones" aparece solo con una conexión propia y lleva ahí. Se prueba con founder e investor.
- CA-39: cada persona (founder o investor, dueña o miembro) ve solo sus IA, con "que se identifica como", "Conectada", fecha y hora, último uso y vencimiento. Dos "Claude" de la misma persona se distinguen por esos datos. El dueño no ve las del miembro y lo dice `ai_connections_scope`. El miembro ve las suyas y puede desconectarlas.
- CA-40 (**NOT TESTED** hasta confirmar con una llamada real el estado HTTP que devuelve el servidor MCP ante una credencial revocada; el código indica 401 `connection_revoked`, `shared/mcp_facade.py:100`): Desconectar responde 200, aparece `ai_disconnected` y la fila sale. La siguiente llamada al servidor MCP con esa credencial responde 401 `connection_revoked`. Si la conexión ya estaba revocada en otra pestaña, también responde 200, con el mismo toast. Con un doble que responde 404 `connection_not_available`, se recarga la lista y se decide por ella. Ante un 503, el diálogo sigue abierto con el error. Se prueba con founder e investor.
- CA-41: el contenido hostil en `cliente` se ve literal. Con la lista vacía y `org_habilitada: true` aparecen `ai_connections_empty_help`, la dirección e instrucciones desde `clientes`. Con `interruptor: false` aparece `ai_connect_paused`; con `derecho: false`, `ai_connect_no_plan`; con `org_habilitada: false` y conexiones vivas, `ai_connect_org_disabled` y la lista. Con `org_habilitada: false`, sin conexiones y sin llegar por la ruta, el bloque no aparece. Se prueba en el fondo con `ai_connections_intro_fund`.
- CA-42: la línea "Tus IA conectadas: {n}. Ver" muestra el número de la lista y lleva con 1 clic a Conexiones de IA con el foco en el bloque. Con la lista en error, la línea no aparece y Memoria carga normal.
- CA-43: después de confirmar o descartar, el foco pasa al título de la siguiente tarjeta, o al subtítulo "Por confirmar" si no queda ninguna. Con DR-1 (v10), todos los Confirmar son secondary: no hay primary que mover.
- CA-44: con `mcp-connections-list` en error, Conexiones de IA se oculta (salvo por la ruta, que muestra el error con Reintentar), y en Memoria desaparecen la casilla y la línea de IA conectadas sin romper nada.
- CA-45: mientras R-0 no esté desplegado, el enlace `/settings?bloque=memoria` que deja la IA abre igual la pestaña con el foco en Memoria (alias).
- CA-47 (W4 y A): una startup sin `ai_load` y con conexiones vivas ve `ai_connect_no_plan` sin dirección, sus filas con "En pausa por el plan" y Desconectar. La siguiente llamada MCP responde 403 `plan_no_ai`. Se prueba con dueña y con miembro (cada una ve su línea).
- CA-48: un miembro con `solo_duenos: true` ve el bloque, `ai_connect_owners_only`, sin dirección ni "Copiar dirección", y sus conexiones con "En pausa". Ningún texto nombra a una persona.
- CA-49: la dueña cambia a "Solo los dueños" con sesión reciente. Confirma, `POST /mcp-set-owners-only` responde 200 `{solo_duenos: true}`, la lista se relee y el historial de `mcp_org_settings` suma una entrada con valor anterior y nuevo; `mcp_config_audit` no cambia. Sin sesión reciente, el 401 `reauth_required` muestra el panel de reingreso (`reauth_action`: "Confirmar que soy yo") y no se escribe nada. Volver a "Todas las personas" no pide confirmación y guarda `false` explícito. Un miembro o el admin que llaman a la función directo reciben 403 `not_allowed`. La dueña de una startup sin plan ve el interruptor.
- CA-50: con `org_habilitada: false`, fuera de la ruta el bloque y la línea no aparecen si no hay conexiones; por la ruta se ve `ai_connect_org_disabled`. Con conexiones, las filas dicen "En pausa".
- CA-51b (precedencia): con varias causas a la vez, la fila, la línea del bloque y la línea de Memoria usan la misma causa, la primera de global, org, plan y owners. Con `interruptor: false` y conexiones, la fila dice "En pausa" (no "En pausa por el plan") y conserva Desconectar; la línea de Memoria dice `memory_connections_line_paused`.
- CA-66 (terminología): ningún texto del bloque Conexiones de IA ni de su línea en Memoria dice "organización", ni para founder ("startup") ni para investor ("fondo"), comprobado por rol. El nombre propio de la entidad llega como {nombre_org}.
- CA-51: con `interruptor: false`, por la ruta se ve `ai_connect_paused`, sin dirección ni interruptor del dueño. Fuera de la ruta solo aparece si hay conexiones.
- CA-52: un investor con `clientes` vacío ve la dirección, "Copiar dirección" y `ai_connect_no_clients`.
- CA-53 (W1): T5-4b no se publica sin `direccion`. Con `direccion: null` no aparece "Copiar dirección" y se ve `ai_connect_address_error`. Ningún texto menciona una dirección que no está en pantalla.
- CA-54 (W2): la línea "Tus IA conectadas" aparece solo con `n > 0`, o con `org_habilitada: true` e `interruptor` distinto de `false`.
- CA-55 (X1; implementado en el backend, sin desplegar; **NOT TESTED** en navegador): en una organización sin dueño activo, con `solo_duenos: true`, el miembro ve la dirección y las instrucciones y puede conectar. No aparece `ai_connect_owners_only`.
- CA-56: dos dueñas cambian la regla a la vez. Gana la última escritura, las dos quedan auditadas y la pantalla de cada una muestra el valor releído después de guardar.
- CA-57: una dueña deja de serlo, o un miembro pasa a ser dueño. En los dos casos su conexión anterior se revoca (`owner_changed`, `shared/auth_helpers.py:318`), la próxima llamada MCP responde 401 y la fila sale de su lista.
- CA-58 (**NOT TESTED**, requiere un cliente real): con "solo dueños" encendido, la IA de un miembro deja de funcionar en 15 minutos como máximo; la del dueño sigue. Al volver a "Todas las personas", se anota si la IA del miembro vuelve sola o hay que reconectar. Las propuestas que ya hizo siguen pendientes y confirmables, y Deshacer funciona.
- CA-59: con el global `owners_only: true` y la organización sin valor propio, la dueña ve "Solo los dueños" marcado. Al elegir "Todas las personas", queda `solo_duenos: false` en `mcp_org_settings` y el miembro ve la dirección.
- CA-60 (X5, criterio de despliegue): `direccion` de `mcp-connections-list` es igual al `resource_url` que anuncia `mcp-server`.
- CA-61 (Y1 y G3, en startup y en fondo): la dueña única enciende "solo dueños" y se va. Los miembros ven la dirección y conectan. Entra un dueño nuevo: la regla guardada vuelve a regir, el dueño ve "Solo los dueños" marcado con `ai_owners_only_effect` debajo, y las conexiones de los miembros quedan "En pausa" y dejan de funcionar en 15 minutos como máximo.
- CA-62 (Y2, A2): con `solo_duenos: null`, quien no es dueño ve la dirección y `ai_connect_owners_unknown`. La dueña ve el radio sin opción marcada y solo `ai_who_can_connect_unknown`, sin ayuda ni línea de efecto. Con `solo_duenos: false`, la dueña ve solo `ai_who_can_connect_help`; con `true`, solo `ai_owners_only_effect`. Con `solo_duenos` y `tiene_dueno_activo` en `null`, ve lo mismo y ningún texto afirma que la regla esté encendida o apagada.
- CA-63 (Y3): la relectura antes de enviar ya muestra el valor elegido. No hay llamada a `POST /mcp-set-owners-only` y aparece `ai_who_can_connect_already`, nunca `ai_who_can_connect_saved`.
- CA-64: una dueña con la regla encendida y su organización sin plan (`derecho: false`) o no habilitada (`org_habilitada: false`) ve el interruptor con "Solo los dueños" marcado y puede cambiarlo.
- CA-65 (Z3): repetir `POST /mcp-set-owners-only` con el valor vigente responde 200, el historial no suma una entrada y `set_by` no cambia.
- CA-66: el historial no aparece en ninguna pantalla, ni para la dueña ni para el admin. Borrar a una persona deja intactos `solo_duenos` y el historial de su organización.
- CA-46: `high_level_required` y `reauth_required` en Confirmar no pueden darse con la configuración inicial (sin tipos de nivel alto y con sesión de 30 días). Se prueban con dobles o con datos simulados; con datos reales quedan **NOT TESTED**.

**Todos**
- CA-14: con `brain_disabled`, o con un 404 sin `code` en `brain-*`, no hay bloque; por el enlace se ve la línea.
- CA-15: el admin no hace ninguna llamada.
- CA-16: ningún pedido de la insignia sin interacción; al volver el foco, 60 s como mínimo.
- CA-17: ni voseo ni "usted"; nada de memoria en PostHog.
- CA-35: con teclado se llega a todo: avatar, ítem, pestaña, tarjeta, Confirmar, Descartar, switch, Deshacer, casilla y acción. El lector de pantalla anuncia la insignia, los pasos del diálogo y los toasts.
- CA-36: a 375 px no hay scroll horizontal y los botones conservan su área táctil.
- CA-37: con la red cortada a mitad de una confirmación se ve un error, y al volver la red la recarga muestra el estado real (confirmada o no), sin duplicados.

Estado de todos: **NOT TESTED**.

---

## 10. Preguntas abiertas

### Para el dueño
- **P-3 (nombre de la pestaña):** recomiendo mantener "Mi cuenta" y renombrarla, si se quiere, aparte y con su ADR. Ya no afecta a la memoria: desconectar vive en Conexiones de IA.
- **P-4 (R-8): DECIDIDA por el dueño.** `brain-list-entries` devuelve solo las vigentes, más `archivadas` y `archivadas_truncado`.
- **P-5 (ley, vacío 1):** los textos legales de la sección 16. **Recomendado:** aprobarlos antes de publicar; son bloqueo de publicación (MCP-37).
- **P-6 (ley, vacío 2):** declarar la auditoría de 365 días como interés legítimo de seguridad y anonimizarla en la purga (R-9). **Recomendado: sí.**

### Para `design-reviewer`
- **DR-1 (resuelto, ronda de correcciones del 2026-12-21):** todos los Confirmar son **secondary** (opción "todo secundario", `cybersecurity` C-2): ningún botón empuja a confirmar. Cuando una tarjeta sale, el foco pasa a la siguiente. Antes: primary en la tarjeta confirmable más antigua.
- **DR-2 (resuelto con el dueño):** lista plana para todos, ordenada por tipo, con Deshacer ghost por fila. Agrupar por conexión solo si hay más de 3 entradas por conexión, y no antes de ver entradas reales.
- **DR-3 (resuelto):** la casilla va en la nueva propiedad `children` de `ConfirmationDialog`. Pasa por `design-system-architect`.

### Para `cybersecurity`
- **C-1:** ¿confirmar una propuesta ajena (`propuesta_por_ti: false`) debería pedir sesión reciente? No lo decido aquí. Hoy pide sesión válida de 30 días (decisión D).
- **C-2:** DR-1, primary o todas secondary.
- **C-3 (firma pendiente, Z2 y H4):** excepción a lo que la organización eligió. Sin dueño activo, la regla guardada "solo dueños" no rige y los miembros pueden conectar. Al volver un dueño, esas IA quedan en pausa en 15 minutos como máximo, sin aviso al miembro.

### Para el dueño (nuevas)
- **Decisiones cerradas (2026-12-21, D203):** R-11, R-12, R-14, R-16 y R-17 aprobadas. La regla y su historial viven en la organización, se heredan y no se apagan al irse el último dueño. Encender "solo dueños" no revoca conexiones (D203 punto 3, reversible). D189 queda como criterio de autogestión.
- **P-11 retirada en v8:** no existe `regla_fijada_por_ti` ni se pedirá; la reemplaza `ai_owners_only_effect`. El admin no fuerza "solo dueños" a toda la plataforma. P-9 sigue en el backlog.
- **P-7 y P-8: decididas por el dueño el 2026-12-21.** Se agregan `direccion` (R-11) y `solo_duenos` (R-12), y la regla pasa a manos del dueño de cada organización (R-14).
- **P-10, cerrada en v6:** no se construye ningún aviso. El interruptor está siempre a la vista de la dueña, y el miembro bloqueado se lo pide. Si una dueña pide un aviso, va al backlog. Texto anterior, como referencia: en su propia vista, el interruptor "Quién puede conectar una IA" está siempre a la vista en el bloque, con `ai_who_can_connect_help`. Además, la línea "Tus IA conectadas" en Memoria se ve con `n = 0` cuando la organización está habilitada. Nada más: sin insignias, banners ni correos. Pasada la primera publicación, se mide si alguna dueña cambió la regla (evento de auditoría de R-14).
- (Retirada en v5) P-7 (dirección para conectar): el frontend no tiene de dónde leer la dirección del servidor MCP. **Recomendado:** agregar un campo aditivo `direccion` a `mcp-connections-list`, leído de la misma configuración del servidor, para tener una sola fuente. Alternativa: una variable del frontend por entorno, que puede quedar distinta de la del servidor. Es un campo nuevo, así que requiere tu aprobación (R-11).
- (Retirada en v5) P-8 (solo dueños conectan): `owners_only` no viene en la respuesta. **Recomendado:** agregar `solo_duenos` (booleano, aditivo) a `mcp-connections-list` para mostrar `ai_connect_owners_only` antes de que la persona lo intente. Requiere tu aprobación (R-12).
- **P-9, pasa al backlog en v5 (propuestas descartadas y vencidas):** hoy no tienen borrado propio. No hay `delete_at` ni política de vida en `brain_proposals` (`brain.py` solo borra documentos de tema [verificado]), así que se conservan hasta que se purga la organización. **Recomendado:** una vida de 90 días después de resolverse, en el backlog, para declararla en la retención.

### Lo que no pude verificar
- Que R-11, R-12 y R-14 estén desplegados: los leí en el worktree `backend-mcp`, sin desplegar ni correr sus pruebas.
- R-16 (`tiene_dueno_activo`) y el `solo_duenos` efectivo: los leí en el worktree, sin desplegar ni correr sus pruebas.
- R-17: lo leí en el worktree con su prueba de privacidad, sin desplegar ni correr la suite.
- Si un miembro tiene que reconectar al volver a "Todas las personas" (CA-58, requiere un cliente real).
- El estado HTTP real que devuelve el servidor MCP ante una credencial revocada (el código dice 401 `connection_revoked`; CA-40 queda NOT TESTED).
- Qué plan incluye `ai_load` en producción: depende de lo que cargue el admin.
- Que Radix ponga el foco inicial en Cancelar dentro de `ConfirmationDialog` (lo indica la documentación de Radix; sin navegador).
- Que el login complete solo el email.
- Que `Index` respete `next=/settings/memoria`.
- La forma real de un 404 del gateway.
- Que `restore-account` no reviva pendientes (inferido de `persona_sale`: anula y no hay ruta inversa; sin prueba leída).

---

## 11. Requiere desarrollo

| ID | Qué | Estado |
|---|---|---|
| R-0 | `mcp_views.py:420`: `/settings?bloque=memoria` pasa a `/settings/memoria` | Dependencia de T5-4a, la hace la sesión principal |
| R-1 | Bloque Conexiones de IA (T5-4b, sección 3.8) | Se publica junto con T5-4a |
| R-3 | Fecha de confirmación por entrada | Backlog |
| R-4 | Textos de Claude (6.2) | Backend |
| R-5 | Marca de nivel alto por propuesta | Backlog |
| R-6 | Desplegar `brain-*`. **Crear las rutas del gateway de `mcp-connections-list` y `mcp-connection-revoke`**, que hoy no existen en `gateway/openapi.yaml` [verificado], y desplegar esas dos funciones | Lo ejecuta el dueño. Sin esto, T5-4a no puede desconectar y T5-4b no funciona |
| R-7 | Auditoría de Deshacer con vida propia de 365 días (D198 punto 3) | **Dependencia de publicación.** `backend-engineer`. Hoy no existe. NOT TESTED |
| R-8 | `brain-list-entries` con solo las vigentes, más `archivadas` (entero) y `archivadas_truncado` (booleano), aditivos | **Decidido por el dueño.** Lo construye el backend antes de T5-4a |
| R-9 | Anonimizar el `sub` de `brain_audit` al purgar la cuenta (P-6) | **Dependencia de publicación.** `backend-engineer`. Hoy no existe. NOT TESTED |
| R-10 | Redesplegar `auth-purge-scheduled` antes del primer documento real de memoria | Contrato, sección f; lo ejecuta el dueño |
| R-11 | `direccion` en `mcp-connections-list` | Aprobado por el dueño el 2026-12-21; lo construye `backend-engineer`. Dependencia de publicación de T5-4b |
| R-12 | `solo_duenos` en `mcp-connections-list` | Aprobado el 2026-12-21; `backend-engineer` |
| R-14 | Regla "solo dueños" por organización, que fija su dueño: `POST /mcp-set-owners-only`, solo dueño, sesión reciente, auditada, con el patrón de `brain-set-confirm-option`; inicial "todas las personas" (D176) | Aprobado el 2026-12-21. Hecho en el worktree `backend-mcp`: `POST /mcp-set-owners-only` y `mcp_access.owners_only_for`. **No reemplaza** el ajuste global: manda lo que fijó la organización y, si no fijó nada, vale el global (hoy apagado). Sin pantalla de admin |
| R-16 | `tiene_dueno_activo` en `mcp-connections-list`, y "solo dueños" apagado al decidir cuando no hay dueño activo (D187) | Implementado en el worktree `backend-mcp`, sin desplegar. En navegador: NOT TESTED |
| R-17 | Historial de la regla en `mcp_org_settings` (últimas 50 entradas: quién, cuándo, valor anterior y nuevo), en la misma transacción, borrado con la organización, sin escribir en `mcp_config_audit`; el mismo valor no suma entrada; borrar a una persona no lo toca (D123) | Construido en el worktree `backend-mcp`, sin desplegar ni probar en navegador |
| R-15 | Sumar "Conectar tu IA" a lo que lista Tu plan (`src/lib/planCopy.ts`) | Solo presentación, pero hay que confirmar qué plan incluye `ai_load`. No está en esta ronda: fuera de alcance |
| R-13 | Propiedad `children` en `ConfirmationDialog` y rótulo de paso en `busy` | `design-system-architect`, antes de construir |

**Componentes:** `AnchorBlock`, `Tabs`, `Card`, `SectionCard`, `Badge`, `StatusBadge`, `Button`, `Switch`, `Checkbox`, `ConfirmationDialog` (con una sola acción y `description` como ReactNode), `SkeletonSection`, `EmptyState` y toast.

**Falta en el catálogo:** el recuadro de tercero, la insignia sobre el avatar y la pestaña, y `children` en `ConfirmationDialog` (R-13). La variante de diálogo con dos acciones que pedía la v2 ya no hace falta.

---

## 12. Contraste con el diseño, con decisiones y con la v2

| Antes decía | El código o el registro dice hoy | Adopté | Motivo |
|---|---|---|---|
| Enlace `/settings?bloque=memoria` | `return_path._RE` rechaza `?` | `/settings/memoria`, R-0 | H1 (v2) |
| v2: "basta con la ruta" | `Settings.tsx:28` fija la pestaña con `useState` y `useSectionAnchor.ts:13` lee solo `?bloque=` | Pestaña y bloque derivados de la URL en cada navegación; el hook acepta `fromPath`; `ready` atado a cargado y visible | **N1** |
| v2: el diálogo comprueba la sesión al abrirse | Pueden pasar más de 10 minutos con el diálogo abierto | Se vuelve a leer `brain-count-pending` al pulsar; `reauth_required` en cualquier paso lleva al panel | **N2** |
| v2: propia si `sesion_ia` está en la lista; ajena: "sigue conectada" | `connection_info` no mira si la conexión está activa; la lista puede fallar | Desconectar solo si es propia y activa; si no, no se afirma que siga conectada | **N3** |
| v2: `{pide_*}` por rol; `memory_no_owner` con "nadie puede proponer" | `owners_only` es un ajuste del admin (`mcp_access.py:27`) | `{pide_*}` por datos; `memory_no_owner` acortado | **N4** |
| v2 y v3: 404 de revocar = "ya estaba desconectada" | **Corregido en v4.** Revocar una conexión propia ya revocada responde **200** (`revoke_family` es idempotente). El 404 sale solo si el documento no existe o es ajeno [verificado `mcp-connection-revoke/main.py:83-91`] | El 404 se trata como "no pudimos desconectarla" y se recarga la lista para decidir. Texto nuevo: "Esta IA ya no figura entre tus conexiones. Actualizamos la lista." Un 404 sin `code` se trata como 503 | **N5 corregido (v4)** |
| v2: segundo botón y variante nueva; v3: todo en `description` | `description` es un `<p>` | Una acción; `description` solo con el cuerpo; la casilla, la nota, el enlace y la región van en `children` (R-13, pasa por `design-system-architect`); foco en Cancelar; `busy` muestra el paso | **N6 (v4)** |
| v2: "En uso" completo | `listar_entradas` trae todos los estados, con tope de 400 y orden por id | R-8 **decidido**: solo vigentes, más `archivadas` y `archivadas_truncado`; "Archivadas: {n}" sale del campo; `entries_truncated` acortado | **N7** y decisión del dueño |
| v2 y v3 previa: desconectar en "Configuración, Mi cuenta" | La lista de conexiones no existe; las conexiones son por organización (`mcp-connections-list` filtra por organización) | Bloque propio **Conexiones de IA** en la pestaña Integraciones (id `ai-connections`), con ruta `/settings/conexiones-ia` | Decisión del dueño (idea de Kool). Va junto a Memoria para que quien deshace desconecte sin buscar. No va en Mi cuenta porque cada conexión da acceso a una organización y no a la persona en general |
| v2: textos de `n`, de ajena y sin conexión | Sin dato | Textos de N8 | **N8** |
| `revert_other_gone_hint` v2: "escríbenos" | `ORPHAN_REASONS` revoca las conexiones de quien sale | "ya no puede proponer" | **N8** |
| Legal sin mencionar | `docs/legal` no menciona memoria ni MCP | Sección 16; bloqueo de publicación | **Vacío 1** |
| Auditoría de 365 días | Guarda el `sub` | Solo ids; anonimizar en la purga (R-9) | **Vacío 2** |
| Ciclo de vida incompleto | `persona_sale`, `org_deletion`, `data_inventory` incluye `brain_*` | Sección 14 y CA-31 a CA-33 | **Vacío 3** |
| Último dueño | D187: el interruptor se apaga | CA-28, sin correo | **Vacío 4** |
| Memoria del fondo con datos de una startup | D188: riesgo aceptado | Aviso fijo, línea en Permitir y backlog | **Vacío 5** |
| Propuesta hostil | Sin dato | Recuadro de tercero, sin autofoco, CA-27 | **Vacío 6** |
| Cambios en vivo | `owner_changed` y `org_changed` invalidan la sesión | Todo 403 recarga; CA-11 | **Vacío 7** |
| Límites | `brain_config.py` | Sección 13, CA-30 | **Vacío 8** |
| Dos organizaciones | Los claims llevan una sola | El bloque nombra la organización | **Vacío 9** |
| Caducidad "Vence el {fecha}" | Sin dato | "Vence en {n} días", con énfasis sin color | **Vacío 10** |
| Organización pausada: solo lectura | `brain_disabled` también rechaza las lecturas (`brain.py:359`) | Se oculta; MCP-57 | **Vacío 11**: lo pedido no es posible sin backend |
| Sesión larga | Se registra `quien_confirmo` y `sesion_ia` | Se mantiene; lo firma `cybersecurity` | **Vacío 12**, decisión D |
| D188: "restaurar" | `MEMORY_ACTIONS` no lo incluye | Texto honesto; contradicción registrada | H5 (v2) |
| D188: "conexión" | El glosario reserva "Conexión" para fondo y startup | "conexión de IA" | H6 (v2) |
| ADR-0096 punto 2, `mcp-piloto.md` P7 y P8 | D186 y D187 | D186 y D187 | Hay que marcarlos como reemplazados |
| "Tu cuenta" | `Settings.tsx:54`: "Mi cuenta" | "Mi cuenta"; ya no se usa para desconectar | P-3 |

| v3: bloque Conexiones de IA solo para desconectar, vacío sin salida | A1 de `conectar-con-tu-ia-mcp.md` tiene la dirección y las instrucciones; `clientes` trae `pasos` y `url_abrir` [verificado] | Un solo bloque para conectar y desconectar; instrucciones desde `clientes`; vacío con salida | **Prioridad 1 (v4)** |
| v5: R-14 "reemplaza el ajuste global" y el piloto "solo dueños" | `owners_only_for`: manda la organización y, si no fijó nada, vale el global [verificado] | R-14 corregido; líneas 122 y 132 corregidas; `mcp-piloto.md` marcado | **X3, F1, F2 (v6)** |
| v4: "Solo el dueño puede conectar" sujeto a R-12; los miembros sin aviso | `owners_only` es global y lo fija el admin [verificado `mcp_access.py`]; el dueño decidió que sea por organización y que lo fije el dueño | Interruptor del dueño (R-14); el miembro ve que existe y a quién pedírselo | **Prioridad 1 (v5)** |
| Pedido: "Solo el dueño puede conectar" usando `derecho` e `interruptor` | `interruptor` es el interruptor global y `derecho` es el plan; `owners_only` no viene en la respuesta [verificado] | `derecho` e `interruptor` con sus propios textos; el de solo dueños queda sujeto a R-12 | Verificado en el código (v4) |
| `conectar-con-tu-ia-mcp.md`: la dueña ve y desconecta las IA del equipo y "Desconectar todas mis IA" | `mcp-connection-revoke` solo revoca las propias; no hay endpoint para todas (`revoke_all_for_user` sin endpoint) | Corte 2; marcado en ese flujo | **Prioridad 1 (v4)** |
| `conectar-con-tu-ia-mcp.md:383`: "vence a los 30 días sin uso" | `connection_exp = now + connection_ttl_hours` al activarse (720 h, techo 2160) y sin vida deslizante [verificado `mcp_oauth_store.py:578, 601, 673`] | v5: el texto no dice una duración, porque `connection_ttl_hours` lo fija el admin entre 1 y 2160 horas (inicial 720) (W3) | Prioridad 6 (v4), W3 (v5) |
| v3: "Ir a Conexiones de IA" siempre | Una conexión ajena no se puede desconectar | Solo con una conexión propia | **Prioridad 3 (v4)** |

### Contraste con el MCP de Kool (`MCP-de-cuenta-Kool.pdf`, según lo describe su equipo)
- **Se adopta:** una página propia, con nombre y visible, que lista y revoca los accesos (aquí, el bloque Conexiones de IA).
- **Para el segundo corte:** un catálogo de descubrimiento de lo que la IA puede hacer.
- **No se adopta:** su servidor local por stdio, el device flow ni las herramientas genéricas de lectura y escritura.

---

## 13. Límites que ya existen (vacío 8)

Fuente: `brain_config.py` [verificado]. Los valores iniciales los puede subir el admin hasta el techo que está en el código.

| Límite | Inicial | Techo | Qué ve la persona |
|---|---|---|---|
| Pendientes por persona | 5 | 10 | En el chat, `pending_limit`. En la web, la lista no cambia |
| Pendientes por organización | 20 | 40 | Igual: la IA recibe el rechazo y la web muestra las 20 |
| Propuestas por turno, por persona y día, por organización y día | 3, 15, 40 | 5, 40, 100 | En el chat, `proposal_limit` |
| Entradas en uso | 100 | 200 | Al confirmar, `entries_limit` |
| Caracteres totales | 20.000 | 40.000 | Al confirmar, `chars_limit` |
| Caducidad | 14 días | 30 | "Vence en {n} días" |
| Lecturas por persona y hora (web) | 600 | 3.000 | `read_limit` |
| Deshacer por persona y hora | 30 | fijo | `revert_rate_limit` |
| Deduplicación | La misma persona con la misma clave produce el mismo `proposal_id` (`_proposal_id`) | Sin dato | Una propuesta repetida no se duplica en la lista |
| Lista de pendientes | 200 por respuesta | Sin dato | `pending_truncated` |
| Lista de entradas | Hoy 400 contando todos los estados; con R-8, solo vigentes | Sin dato | `entries_truncated` |

---

## 14. Casos extremos y ciclo de vida

| Caso | Qué pasa | Criterio |
|---|---|---|
| **Miles de entradas** | Con R-8 solo llegan las vigentes (el máximo en uso es 100 por defecto y 200 de techo). Si la respuesta viene truncada, aparece `entries_truncated`. Las archivadas se cuentan en el servidor | CA-34 |
| **Texto largo, RTL o con control** | Texto plano, `pre-line`, corte de palabras, `unicode-bidi: isolate`, "�" | CA-4 |
| **Dos pestañas abiertas** | Confirmar en una y después en la otra da `memory_already_confirmed` o `not_pending`, y la otra se recarga. La insignia se pone al día al volver el foco | CA-20 |
| **Red caída a mitad** | Error, y al volver se recarga para ver el estado real. Nunca se da por hecho | CA-37 |
| **Doble clic** | Botones deshabilitados mientras corre. El servidor es idempotente (`ya_confirmada`) | CA-20 |
| **Atrás y adelante** | La pestaña se deriva de `location.key` | CA-24 |
| **Teclado y lector de pantalla** | Foco visible; `aria-label` en la insignia; `aria-live` en los pasos y resultados; el foco vuelve al disparador al cerrar el diálogo | CA-35 |
| **Móvil** | Ancho completo, sin scroll horizontal, área táctil de 44 | CA-36 |
| **Memoria apagada globalmente** | 503 `brain_disabled`: bloque e insignia ocultos; por el enlace, `memory_paused` | CA-14 |
| **Memoria en pausa para la organización** | Igual: también rechaza las lecturas (MCP-57) | CA-14 |
| **Ex miembro** | Sin sesión válida (`org_changed` o `inactive`), no llega. Sus pendientes se anulan, sus entradas siguen con "una persona que ya no está" y sus conexiones se revocan (`ORPHAN_REASONS`) | CA-31 |
| **Misma IA conectada por dos personas** | Son dos conexiones con ids distintos y dos `sesion_ia`. Deshacer actúa sobre una sola; cada persona solo desconecta la suya. El origen muestra el nombre de cada una | CA-26 |
| **Conexión revocada con una propuesta pendiente** | La pendiente sigue y se puede confirmar o descartar. El origen la muestra con el nombre declarado si `connection_info` aún la lee (no mira si está activa). Deshacer la descarta. Sin casilla | CA-26 |
| **Spam de una IA** | Topes por turno, día, persona y organización, más la deduplicación. La lista no pasa de 20 por defecto. Deshacer descarta en bloque las pendientes de esa conexión | CA-30 |
| **Eliminar la cuenta** | `account_deletion` llama a `person_left`: anula pendientes y marca `autor_ya_no_pertenece`. Lo confirmado queda en la organización | CA-31 |
| **Restaurar la cuenta** | No revive pendientes anuladas ni conexiones revocadas. La persona vuelve como miembro y ve "En uso" | CA-32 |
| **Eliminar la organización** | `org_deletion` llama a `person_left` por cada miembro. La purga programada borra `brain_*` (`data_inventory.py:152-158` [verificado]). **R-10:** redesplegar `auth-purge-scheduled` antes del primer documento real | CA-33 |
| **El último dueño se va o deja de ser dueño** | El interruptor se apaga solo (D187). El bloque del miembro cambia en el siguiente pedido de la insignia. Sin correo (MCP-53) | CA-28 |
| **Una startup se desconecta del fondo** | La memoria del fondo se conserva (D175 punto 4). Riesgo aceptado del piloto (D188): `fund_memory_notice`, una línea en la página Permitir del fondo (`conectar-con-tu-ia-mcp.md`, a confirmar en su flujo) y regla de retirada en el backlog, con `cybersecurity` | CA-12 |
| **Organización sin dueño con "solo dueños" guardado** | El miembro conecta. Si entra un dueño, la regla vuelve a regir y la IA del miembro queda en pausa en 15 minutos como máximo, sin aviso previo (riesgo declarado, C-3) | CA-61 |
| **Cambio de rol o de interruptor mientras miras** | Todo 403 recarga el estado. Un cambio de dueño invalida la sesión (`owner_changed`) | CA-11 |

---

## 15. Análisis de cambio (cloudvalley-criterio)

1. **Sentido común.** Un bloque que contesta "qué sabe la IA y qué me pide confirmar", con una acción por propuesta. Deshacer y desconectar en una sola decisión, con la casilla.
2. **Clics.** Confirmar: 2 o 3. Interruptor: 4, u 8 si hay que volver a entrar. Deshacer: 5, 6 con la casilla, 9 o 10 si hay que volver a entrar.
3. **Roles.** Las cuatro vistas, la organización sin dueño, el admin y la persona con dos conexiones están cubiertos. Los textos se eligen por datos, no por suposiciones de rol.
4. **Estética.** Ningún primary en Memoria: Confirmar es secondary en todas las tarjetas (DR-1, C-2). Recuadro de tercero neutral. Se descartó el diff en colores (el color no puede ser la única señal) y el segundo botón del diálogo (dos acciones destructivas en el mismo lugar).
5. **Coherencia.** Respeta D186, D187, D189, D190, D203, ADR-0016 y D104. Ajusta el texto de D188 y registra su contradicción con el código.

---

## 16. Textos legales que faltan (vacío 1: bloqueo de publicación, MCP-37)

`docs/legal/politica-de-privacidad.md`, `proveedores.md`, `retencion-y-eliminacion.md` y `terminos-basicos.md` no mencionan la memoria, el MCP ni la IA [verificado por búsqueda]. Hay que agregar:

1. **Qué se guarda.** Reglas, decisiones, términos, criterios y la tesis del fondo, en texto que proponen las IA conectadas por el equipo y que confirma una persona de la organización. Además, quién propuso, quién confirmó, desde qué conexión, y las versiones.
**Redacción propuesta, sujeta a revisión legal. El responsable legal sigue sin definir.**

2. **Quién lo carga.** Cada organización decide quién puede conectar una IA: todas las personas o solo sus dueños. Lo propone la IA que conecta una persona de la organización. Lo confirma una persona de esa organización. El equipo de CloudValley no accede a este contenido desde la plataforma (D186).
3. **Proveedor de la IA.** La IA es del proveedor que elige cada empresa (ADR-0096 punto 6). CloudValley le entrega la memoria y las métricas cuando la IA las consulta, y ese proveedor trata esos datos según sus propias condiciones. Cómo se califica jurídicamente a ese proveedor en `proveedores.md`: **redacción sujeta a revisión legal**.
4. **Retención.**
   - Las entradas duran lo que dure la organización. Lo archivado también se conserva: Deshacer archiva y no borra nada.
   - Las propuestas no confirmadas vencen a los 14 días (configurable hasta 30). Las vencidas y descartadas hoy se conservan hasta que se purga la organización: no hay borrado propio [verificado]. Ver P-9.
   - La auditoría de Deshacer guarda durante 365 días solo ids, nunca contenido ni nombres, y el `sub` se anonimiza cuando se purga la cuenta. **Está aprobado (D198 punto 3, P-6), pero hoy no existe:** depende de R-7 y R-9. Esta sección 16 no se da por aprobada hasta que estén construidos y probados.
   - Las conexiones de IA vencen a un plazo fijo desde que se activan, sin renovación por uso. El plazo lo fija el admin entre 1 hora y 90 días; el inicial es 30 días (`connection_ttl_hours` [verificado]).
   - Backlog: borrar una entrada archivada ante un pedido de supresión.
   - La auditoría de lecturas dura 30 días.
   - Se guarda quién cambió la regla de quién conecta una IA, con la fecha, y se borra con la organización (R-17). Borrar a una persona no toca esa regla ni su historial: el identificador interno de quien la cambió queda mientras la organización exista, sin nombre ni correo (D123).
   - Por qué la auditoría de Deshacer (`brain_audit`) sí se anonimizará con R-9: es un registro de seguridad de CloudValley, no un dato de la organización.
5. **Eliminación.** Al eliminar la organización, se borra toda su memoria con la purga programada. También se borra la regla de quién conecta una IA, con su historial: se guarda quién la cambió, con la fecha, y se borra con la organización (R-17). Al eliminar una cuenta, el identificador interno de quien cambió la regla queda en el historial mientras la organización exista, sin nombre ni correo (D123). Al eliminar una cuenta, sus propuestas se anulan y lo ya confirmado queda en la organización como dato de esa organización.
6. **Fondo.** La memoria del fondo se conserva aunque una startup se desconecte. No debe guardar cifras de las startups (riesgo aceptado del piloto, solo con el fondo demo, F-08).

---

## 17. Fallas que busqué en este flujo

**Límite aceptado (null sin false).** Con un campo en `null` y ninguno en `false`, `pauseCause` devuelve `null` y la fila dice "Conectada": describe el registro, no afirma que funcione. No se agrega el estado "Estado sin confirmar" ni una línea de motivo por fila.

1. **La ruta no cambiaba la pestaña** (N1). Corregido con la URL derivada en cada navegación y `location.key`. Riesgo residual: otro bloque de Configuración que dependa del `useState` actual. Lo cubre CA-24.
2. **La sesión vence con el diálogo abierto** (N2). Se relee al pulsar. Residual: vence entre la lectura y el POST (menos de 1 s). Lo cubre `reauth_required` en cada paso.
3. **Afirmar "sigue conectada" sin saberlo** (N3). Fuera del caso propio y activo, se usa un condicional.
4. **Desconectar la IA equivocada.** Solo con la casilla, y solo si es propia y activa. El servidor lo vuelve a comprobar.
5. **Desconectar corta el chat en curso.** La nota lo avisa y la casilla sale desmarcada por defecto.
6. **Propuesta que imita al sistema.** Recuadro neutral, rótulo fuera del texto, sin autofoco. Residual: una persona apurada igual puede confiar. Lo revisa `cybersecurity`.
7. **"En uso" incompleto con historial largo.** Lo resuelve R-8, que ya está decidido. Si el frontend sale antes que R-8, el cliente descarta las entradas que no estén en uso, la línea de archivadas no aparece (sin campo no hay cifra) y el aviso cubre el truncado.
15. **Desconectar desde dos lugares** (el diálogo de Deshacer y Conexiones de IA). Usan el mismo endpoint, que es idempotente, y el 404 `connection_not_available` tiene texto propio en los dos.
16. **El dueño espera ver las IA de su equipo.** El piloto no lo permite (corte 2); el bloque lo dice con `ai_connections_scope`, para que no lo lea como que nadie más conectó nada.
8. **`org_habilitada: null` oculta el interruptor** a un dueño sin datos. Aceptado: sale apagado, que es lo que decidió el dueño.
9. **La insignia queda vieja.** Aceptado por el tope de lecturas.
10. **Publicar sin textos legales.** Es bloqueo de publicación explícito (sección 16).
11. **Prometer en un texto legal una retención que el código no cumple** (J1, J2). R-7 y R-9 son dependencias de publicación; la sección 16 espera a que existan.
12. **Tope de 50 nombres** (MCP-60). "Una persona que ya no está" puede ser falso y llevar a `revert_other_gone_hint`, que se eliminó: la pista actual es neutral y no afirma nada sobre la persona. Riesgo declarado. Recomiendo atender MCP-60 antes de abrir a organizaciones grandes.
13. **Casilla dentro de un `<p>`.** El HTML sería inválido si no se resuelve (DR-3).
14. **Desfase de despliegue.** Un 404 sin `code` en `brain-*` oculta el bloque; en revocar se trata como 503 y nunca oculta nada.

---

17. **Decidir por un 404 que la IA "ya estaba desconectada"**, cuando en realidad pudo ser ajena o inexistente. Corregido: se decide por la lista recargada.
18. **Instrucciones escritas en el código** que no coinciden con el registro de clientes del admin. Se usan `clientes[].pasos`.
19. **Un texto que pide copiar una dirección que no está en pantalla.** R-11 pasa a ser dependencia de publicación, y el vacío ya no menciona la dirección (W1).
20. **Un miembro que, con "solo dueños", ve la dirección y no puede conectar.** Ahora ve `ai_connect_owners_only`, sin dirección.
21. **Un miembro que nunca se entera de que existe la función.** El bloque y la línea se ven para todas las personas cuando la organización está habilitada.
22. **"Conectada" en una conexión que el servidor rechaza** (sin plan, con la organización deshabilitada o con "solo dueños"). Ahora dice "En pausa" (W4).
23. **Mandar a Tu plan a responder algo que Tu plan no dice.** Verificado: no lo dice. El texto no lo promete hasta R-15.
24. **Prometer "no se cortan" cuando dejan de funcionar en 15 minutos.** El texto de confirmación dice las dos cosas.
25. **Mandar a pedírselo a un dueño que no existe** (X1). Sin dueño activo vale "todas las personas" (R-16).
26. **Prometer que vuelven a funcionar sin reconectar** (X2). No se probó; el texto dice que puede hacer falta.
27. **Decir que el admin decide quién conecta** (X3). Decide la organización; el global solo vale si la organización no fijó nada.
28. **Un "Prueba de nuevo" ante un dato que falta por configuración** (X5). Ahora dice a quién escribir.
29. **Un dueño nuevo con una regla que no eligió** (Y1, Z1). La regla rige, ve su efecto en `ai_owners_only_effect` y puede cambiarla.
32. **El miembro que conectó sin dueño queda en pausa sin aviso** (Z2). Riesgo declarado; firma pendiente de `cybersecurity` (C-3).
33. **Prometer que se anonimiza algo que se conserva** (H1). La regla y su historial son de la organización (D123).
30. **Decir "Guardamos" sin haber guardado** (Y3). Ahora `ai_who_can_connect_already`.
31. **Silencio cuando no se pudo leer la regla** (Y2). Ahora la dirección se muestra con una línea que no afirma nada.

## Qué cambió de v2 a v3

| Punto | v2 | v3 |
|---|---|---|
| N1 | Solo la ruta | Pestaña y foco derivados de la URL, `fromPath`, `ready`, `location.key`; CA-23 y CA-24 |
| N2 | Sesión leída al abrir el diálogo | Releída al pulsar; `reauth_required` en cualquier paso lleva al panel; CA-25 |
| N3 | "Sigue conectada" para la ajena | Propia y activa o condicional; texto nuevo; CA-26 |
| N4 | `{pide_*}` por rol; `memory_no_owner` largo | Por datos; acortado |
| N5 | 404 de revocar como fallo | Recarga y deja solo Deshacer; 404 sin `code` como 503 |
| N6 | Dos botones y variante del catálogo | Una acción y una casilla, `aria-live`, nota del chat; sin variante nueva; DR-3 |
| N7 | "En uso" sin aviso | `entries_truncated`, R-8 (P-4), CA-34 |
| N8 | Textos de `n`, de persona que ya no está y sin conexión | Textos nuevos |
| Vacío 1 | Sin legal | Sección 16, P-5, bloqueo de publicación |
| Vacío 2 | 365 días sin más | Solo ids, R-9, P-6 |
| Vacío 3 | Ciclo parcial | Sección 14, CA-31 a CA-33, R-10 |
| Vacío 4 | Sin criterio | CA-28 |
| Vacío 5 | Sin plan | Aviso, Permitir y backlog |
| Vacío 6 | Recuadro sin regla | Recuadro de tercero, CA-27 |
| Vacío 7 | Sin regla | Todo 403 recarga, CA-11 |
| Vacío 8 | Sin límites | Sección 13, CA-30 |
| Vacío 9 | Sin organización nombrada | `{nombre_org}`, una por sesión |
| Vacío 10 | "Vence el {fecha}" | "Vence en {n} días", énfasis, CA-29 |
| Vacío 11 | Sin pausa | Se oculta (el código no permite solo lectura), MCP-57 |
| Vacío 12 | Sesión larga | Registro de quién y desde dónde; firma de `cybersecurity` |
| Casos extremos | Dispersos | Sección 14 |
| Criterios | CA-1 a CA-22 | Más CA-23 a CA-41 |
| R-8 | Recomendado | Contrato decidido: `archivadas` y `archivadas_truncado`; la línea sale del campo |
| Conexiones de IA | En "Mi cuenta" (T5-4b) | Bloque propio en la pestaña Integraciones, `/settings/conexiones-ia`, sección 3.8; todas las menciones a "Mi cuenta" para desconectar se reemplazaron |
| Kool | No estaba | Contraste en tres líneas en la sección 12 |


## Qué cambió de v3 a v4

| Punto | v3 | v4 |
|---|---|---|
| Conexiones de IA | Solo listar y desconectar; vacío sin salida | Conectar y desconectar en un solo bloque; dirección (sujeta a R-11), "Copiar dirección", instrucciones desde `clientes`; vacío con salida; textos para `interruptor`, `derecho` y `org_habilitada` |
| "Solo el dueño puede conectar" | No estaba | Sujeto a R-12: `owners_only` no viene en la respuesta |
| Otras personas y "Desconectar todas" | No marcados | Corte 2; marcado en `conectar-con-tu-ia-mcp.md`; sin endpoint, al backlog |
| 404 al revocar | "Ya estaba desconectada" | No es eso: la revocación repetida responde 200; el 404 recarga la lista y decide por ella; texto nuevo |
| "Ir a Conexiones de IA" | Siempre | Solo con una conexión propia; `revert_other_hint` nuevo |
| Encabezado de Memoria | Sin conexiones | "Tus IA conectadas: {n}. Ver" (CA-42) |
| Diálogo de Deshacer | Todo en `description` | `description` solo con el cuerpo; `children` nuevo (R-13); foco en Cancelar; `busy` con el paso |
| Textos | Textos anteriores | Introducción del fondo, `archived_count` en frase, "que se identifica como" en la fila, fecha y hora para distinguir conexiones |
| DR-1, DR-2, DR-3 | Abiertos | Resueltos; C-1 y C-2 para `cybersecurity` |
| Criterios | CA-1 a CA-41 | CA-7, 25, 26, 30, 38, 39, 40 y 41 corregidos; CA-42 a CA-46 nuevos |
| Legal | Afirmaciones firmes | Sujetas a revisión legal; lo archivado se conserva; conexiones a 30 días desde la activación; P-9 |
| Preguntas | P-3 a P-6 | Más P-7, P-8, P-9, C-1 y C-2 |

## Qué cambió de v4 a v5

| Punto | v4 | v5 |
|---|---|---|
| Quién ve Conexiones de IA | Visibilidad sin roles; "solo dueños" sujeto a R-12 | Toda persona de la organización habilitada. Tabla de qué ve la dueña, el miembro con "solo dueños" y el miembro con "todas las personas" |
| Regla "solo dueños" | Ajuste global del admin | La fija el dueño de cada organización (R-14), con confirmación y su efecto escrito |
| Dirección | Oculta con `ai_connect_address_pending` | `direccion` (R-11) es dependencia de publicación; el vacío ya no la menciona (W1) |
| Línea "Tus IA conectadas" | Siempre, también con `n = 0` | Con `n > 0`, o con la organización habilitada y el acceso sin pausa; la ruta siempre muestra el bloque (W2) |
| Ayuda del vacío | "dura 30 días" | Sin duración: el plazo lo fija el admin (W3) |
| Estado de la fila | Siempre "Conectada" | "En pausa", "En pausa por el plan" o "Conectada" (W4 y A) |
| Sin plan | "Puedes ver qué incluye cada plan en Tu plan" | Dice que las conexiones siguen guardadas y no funcionan; contacto por rol; Tu plan no lo lista hoy (B, R-15) |
| Clics | Desconectar 5 (4) | Desde Memoria 3; desde la app 5 o 6; conectar 4 (3 con pendientes) (W6) |
| Otro flujo | Corte 2 en las IA ajenas y en "Desconectar todas" | También habilitar miembros, pedidos, "Pedir permiso", mitigación fila por fila y vencimiento deslizante (W5 y C) |
| Criterios | CA-1 a CA-46 | CA-40 NOT TESTED hasta confirmar el estado real; CA-47 a CA-54 nuevos |
| Preguntas | P-7, P-8 y P-9 abiertas | P-7 y P-8 decididas; P-9 al backlog; P-10 nueva |

## Qué cambió de v5 a v6

| Punto | v5 | v6 |
|---|---|---|
| Nombres del backend | "Los que publique el backend" | `POST /mcp-set-owners-only`, `owners_only_for`, `direccion`, `solo_duenos` y errores reales (`not_allowed`, `reauth_required`, `invalid_request`) |
| Ajuste global | R-14 lo reemplazaba | Manda la organización; si no fijó nada, vale el global (hoy apagado); el admin no fuerza "solo dueños"; efecto a la vista y CA-59 (X3, F1, F2) |
| Sin dueño activo | No estaba | Vale "todas las personas"; R-16 `tiene_dueno_activo`, CA-55, NOT TESTED (X1, F4) |
| Confirmación del dueño | Prometía volver sin reconectar | Texto nuevo, sin esa promesa; CA-58 con cliente real; decisión cerrada de no revocar; las propuestas siguen confirmables (X2) |
| Texto del miembro | "pídeselo al dueño" | "pídele al dueño de tu {entidad} que lo permita para todas las personas" (X4) |
| Dirección en `null` | "Prueba de nuevo" | "Escríbenos a team@cloudvalley.vc"; CA-60 de despliegue (X5) |
| Interruptor | Se ocultaba sin plan | La dueña lo ve siempre (salvo el global apagado); relee antes de enviar; dos dueñas a la vez (CA-56) |
| Dueño que deja de serlo | No estaba | CA-57 (`owner_changed` revoca) |
| Ayuda del dueño | "solo ve lo que ve en CloudValley" | Retirado mientras no esté verificado |
| P-10 | Recomendación abierta | Cerrada: sin aviso nuevo |
| Legal | Sin regla de quién conecta | 16.2 dice que cada organización decide quién conecta |
| Otros flujos | Línea 591 tachada | Línea borrada; `mcp-piloto.md` 153 y 174 marcadas |

## Qué cambió de v6 a v7

| Punto | v6 | v7 |
|---|---|---|
| Sin dueño activo | "Misma regla de D187" | La regla se calcula al leer, se hereda y vuelve a regir con un dueño nuevo; diferencia con D187 escrita; efecto en las conexiones; CA-61 (Y1, G3) |
| Dueño nuevo | Sin texto | `ai_who_can_connect_inherited`, sujeto a P-11 |
| Historial de la regla | `mcp_config_audit`, sin borrado | En `mcp_org_settings`, últimas 50, misma transacción y borrado con la organización (R-17, G1); 16.4 y 16.5 |
| Decisión citada | D189 | D203; D189 como criterio de autogestión y demanda explícita del dueño (G2) |
| `solo_duenos` en `null` | Sin texto | Dirección con `ai_connect_owners_unknown` (CA-62); paso 4 sin la condición redundante (Y2) |
| Relectura sin cambio | "Guardamos" | `ai_who_can_connect_already` (CA-63, Y3) |
| R-16 | "No existe" | Implementado en el worktree, sin desplegar; CA-55 NOT TESTED en navegador |
| Criterios | CA-1 a CA-60 | CA-61 a CA-64 nuevos (incluye dueña sin plan o no habilitada) |
| Deuda | ADR-0096 punto 2 y `mcp-piloto.md` P7 y P8 sin marcar | Marcados como reemplazados por D186, D187 y D203 |

## Qué cambió de v7 a v8

| Punto | v7 | v8 |
|---|---|---|
| Regla heredada | `ai_who_can_connect_inherited` sujeto a P-11 | Retirados; `ai_owners_only_effect` bajo el radio siempre que la regla esté encendida, más la ayuda `ai_who_can_connect_current` (Z1); CA-61 ajustado |
| Miembro que conectó sin dueño | Sin declarar | Riesgo declarado en las secciones 14 y 17; firma pendiente C-3 (Z2, H4) |
| Repetir el mismo valor | "Vuelve a auditar" | 200 sin entrada nueva ni cambio de `set_by` (Z3, CA-65) |
| Retención de la regla | "Anonimizar `by_user_id`" | No se anonimiza: es de la organización (D123, prueba de privacidad); por qué `brain_audit` sí (H1); CA-66 |
| R-17 | Pendiente | Construido en el worktree, sin desplegar ni probar en navegador; ya no escribe en `mcp_config_audit` (H2, Z4) |
| CA-57 | Dueña que deja de serlo | También miembro que pasa a dueño |
| Historial | Sin declarar quién lo ve | No se muestra a nadie: registro para soporte |

## Qué cambió de v8 a v9

| Punto | v8 | v9 |
|---|---|---|
| Ayuda bajo el radio | `ai_who_can_connect_current` más el efecto | Retirada (A1); una sola línea: ayuda, efecto o "no pudimos leer" |
| `solo_duenos` en `null`, dueña | Sin regla | Solo `ai_who_can_connect_unknown`, sin opción marcada (A2, CA-62) |
| Auditoría de 365 días y anonimización | Dadas por hechas en la sección 16 | Dependencias de publicación R-7 y R-9, que hoy no existen; la sección 16 espera (J1, J2) |
| `ai_owners_only_effect` | Propuesto | Aceptado como decisión (J3) |
| Cierre | Sin lista | "Para construir el frontend" y "Bloquea publicar, no construir" |

## Fuera de alcance de esta ronda (al backlog)
- Endpoint "Desconectar todas mis IA" (hoy solo existe `revoke_all_for_user`, sin endpoint).
- Ver y desconectar las IA de otras personas (corte 2).
- Borrar una entrada archivada ante un pedido de supresión.
- Vida propia para las propuestas descartadas y vencidas (P-9).
- Agrupar "En uso" por conexión (solo con datos reales y más de 3 por conexión).
- (v5) P-9: vida de 90 días para las propuestas resueltas.
- (v5) Métrica de vencimientos naturales de conexiones: cuántas vencen sin que nadie las desconecte.
- (v5) R-15: Tu plan lista "Conectar tu IA".
- (v6) Encender "solo dueños" corta a todos los miembros y no a uno específico. Desconectar a un miembro puntual es el motivo del corte 2.
- (v6) No se miden las conexiones "En pausa" por la regla.
- (v8) Avisar al miembro antes de que su IA quede en pausa por la regla guardada: exigiría exponer el valor guardado (Z2).
- (v7) Contar las organizaciones con `solo_duenos: true` (consulta de solo lectura), para medir la demanda que pide D189 punto 4.
- (v6) Un aviso a la dueña, solo si una dueña lo pide (P-10).

## Para construir el frontend
- **Contratos que ya existen** (en el worktree `backend-mcp`; los de brain, en `shared/brain.py`):
  - los 7 endpoints `brain-*`;
  - `mcp-connections-list`, con `direccion`, `solo_duenos` y `tiene_dueno_activo`;
  - `mcp-connection-revoke`;
  - `POST /mcp-set-owners-only`.
- **Lo que primero agrega `design-system-architect`:**
  - R-13, la propiedad `children` de `ConfirmationDialog` y el rótulo de paso en `busy`;
  - el recuadro de tercero;
  - la insignia sobre el avatar y la pestaña.
- **El resto** sale del catálogo existente: `RadioGroup`, `SectionCard`, `SkeletonSection`, `StatusBadge` y `ConfirmationDialog`.

## Bloquea publicar, no construir
- R-6: rutas de gateway para `mcp-connections-list`, `mcp-connection-revoke`, `mcp-set-owners-only` y los `brain-*` nuevos.
- Textos legales (MCP-37, sección 16), que dependen además de R-7 y R-9.
- Firmas de `cybersecurity`: C-1, C-3 y las pendientes de D198.
- Decisión de `design-reviewer`: C-2 (DR-1).
- R-7 y R-9, construidos y probados.
- Despliegue de R-11, R-12, R-14, R-16 y R-17.
- Recorrido en navegador por rol: founder e investor, dueña y miembro.
