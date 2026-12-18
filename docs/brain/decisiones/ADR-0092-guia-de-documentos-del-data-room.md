# ADR-0092: El Data Room trae una guía de los documentos que pide un fondo

- Fecha: 2026-12-15
- Estado: vigente en código (aprobado por el dueño en el chat el 2026-12-15; backend desplegado desde 98c860a; lista blanca del 2026-12-18 pendiente de despliegue; falta verificar en navegador)
- Origen: pedido del dueño con su documento "Data Room: documentos requeridos para startups" (2026-12-10)
- Secciones afectadas: Data Room (founder); vista del fondo (lo que comparte la startup)
- Revisiones: `product-architect-ux` y `ux-critic` (2026-12-15), con fallas que cambiaron la propuesta inicial

## Problema
La startup llega a un Data Room vacío y no sabe qué tiene que subir para una ronda.

## Decisión (del dueño, sobre las recomendaciones de la revisión)
- **Guía, no documentos precreados (opción A).** En la raíz del Data Room, una lista con los 26 documentos del catálogo en 6 categorías, cada uno con su criticidad (Crítico, Importante, Recomendado) y qué debe contener. No crea nada hasta que la startup sube un documento. Lo subido sale de la lista.
- **"Subir"** abre el diálogo con el nombre ya puesto. La carpeta es la migrada de su categoría (`{company_id}_{clave}`), o una de la raíz con su nombre; si no existe, se crea. El documento guarda `catalog_key` para que la guía lo reconozca aunque se renombre o se mueva.
- **El fondo nunca ve un documento sin subir**, aunque sea público o esté en una carpeta compartida. Lo filtra el servidor en `list_visible_documents` (sus 4 consumidores) y en `track-document-view-event`. Desde el 2026-12-18 con lista blanca (ver abajo).
- **Resumen: "X de 11 críticos subidos"**, no "verificados": hoy la verificación la marca la propia startup. No se menciona el 15% del readiness: no existe en el código.
- **Nombres en inglés** (decisión del dueño), como se usan en la industria. La descripción y el equivalente de LatAm, en español y en trato de tú, en la misma línea (nunca en un tooltip).
- **Catálogo fijo en el código** (`src/lib/dataRoomCatalog.ts`). El servidor guarda la clave sin interpretarla (solo valida su formato). Que lo edite el admin queda para después.
- El miembro también ve la guía y sube, en privado, como en el resto del Data Room (D57).
- **El roadmap compartido no cambia** (decisión del dueño, 2026-12-16): el fondo sigue viendo las tareas pendientes que piden un documento, porque la tarea es del roadmap y no del Data Room. Lo que no ve es el documento sin subir: la tarea le llega sin documento vinculado.

## Ajustes tras la revisión de diseño (decisión del dueño, 2026-12-17)
`design-reviewer` rechazó la primera versión. El dueño aprobó corregir:
- **Ubicación.** Con carpetas o documentos propios, la guía va debajo de la lista: antes medía cerca de 1.500 px y empujaba las carpetas fuera de la pantalla. Con el Data Room vacío, la guía es el punto de partida y "Crear carpeta" queda como alternativa en una línea, sin un segundo estado vacío.
- **Componentes.** Título de `Card` y filas `CardRows`/`CardRow` del catálogo, con su padding y sus separadores.
- **Privacidad.** Lo que se sube desde la guía nace privado, también para el dueño: son los documentos más sensibles (cap table, estados financieros, vesting). "Agregar documento" no cambia.
- **Lo ya subido con otro nombre.** Mientras falte algo, la guía aclara que no hace falta volver a subirlo. Vincularlo queda en el backlog (BL-15).

## Visibilidad para el fondo: lista blanca (decisión del dueño, 2026-12-18)
- **Servidor:** `is_unuploaded` (`shared/resource_sharing.py`) deja ver al fondo solo un documento con `status` `uploaded` o `verified` (`FUND_VISIBLE_DOCUMENT_STATUSES`). Un `status` ausente o desconocido queda oculto: falla cerrada. Rama del backend `fix/dataroom-solo-subidos-visibles` (8bad416), apilada sobre producción (`feature/invitacion-fondo`) y sobre las guardas de pruebas.
- **Guía (frontend):** `coveredCatalogKeys` sigue contando como cubierto todo documento con `status` distinto de `missing`. No se cambia.
- **Por qué coinciden hoy:** los únicos valores que existen son `missing`, `uploaded` y `verified` (tipo `DocumentStatus` del frontend y valores que escriben las funciones del Data Room). La lectura de producción del 2026-12-18 dio 5 documentos, los 5 `uploaded`: no hay documentos antiguos sin `status`.
- **Si aparece un valor nuevo:** el fondo no lo ve y la guía lo cuenta como cubierto. Hay que revisar las dos reglas juntas antes de agregarlo.

## Análisis de cambio
1. Sentido común: una startup nueva ve qué le van a pedir y por dónde empezar.
2. Clics para subir el pitch deck con el Data Room vacío: antes 6 más tipeo y 4 decisiones (crear carpeta, nombrarla, abrirla, agregar documento, nombrarlo, elegir archivo); ahora 3 (Subir, elegir archivo, Subir documento).
3. Roles: founder dueño y miembro ven la guía. El fondo no la ve y deja de ver documentos sin subir. Admin: sin pantalla nueva. Persona invitada: sin efecto.
4. Estética: lista con filas y badges del catálogo existente. Descartado precrear 26 filas: abruma, ensucia los datos y las expone al fondo.
5. Coherencia: amplía el alcance con aprobación del dueño (registrada en scope-lanzamiento.md). Mantiene Falta, Subido y Verificado (ADR-0005).

## Pendiente
- "Ya lo tengo" (vincular un documento ya subido con otro nombre) y "No aplica": no están en esta versión (BL-15).
- Desplegar la lista blanca del servidor (lo hace el dueño) y confirmarlo con `gcloud functions describe` (revisión nueva y `updateTime` posterior al 2026-12-18).
- Validar el catálogo con un abogado y con uno o dos fondos (lo pide el propio documento del dueño).
