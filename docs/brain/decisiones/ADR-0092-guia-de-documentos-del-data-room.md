# ADR-0092: El Data Room trae una guía de los documentos que pide un fondo

- Fecha: 2026-12-15
- Estado: vigente en código (aprobado por el dueño en el chat el 2026-12-15; falta desplegar el backend y verificar en navegador)
- Origen: pedido del dueño con su documento "Data Room: documentos requeridos para startups" (2026-12-10)
- Secciones afectadas: Data Room (founder); vista del fondo (lo que comparte la startup)
- Revisiones: `product-architect-ux` y `ux-critic` (2026-12-15), con fallas que cambiaron la propuesta inicial

## Problema
La startup llega a un Data Room vacío y no sabe qué tiene que subir para una ronda.

## Decisión (del dueño, sobre las recomendaciones de la revisión)
- **Guía, no documentos precreados (opción A).** En la raíz del Data Room, una lista con los 26 documentos del catálogo en 6 categorías, cada uno con su criticidad (Crítico, Importante, Recomendado) y qué debe contener. No crea nada hasta que la startup sube un documento. Lo subido sale de la lista.
- **"Subir"** abre el diálogo con el nombre ya puesto. La carpeta es la migrada de su categoría (`{company_id}_{clave}`), o una de la raíz con su nombre; si no existe, se crea. El documento guarda `catalog_key` para que la guía lo reconozca aunque se renombre o se mueva.
- **El fondo nunca ve un documento sin subir** (`status == "missing"`), aunque sea público o esté en una carpeta compartida. Lo filtra el servidor en `list_visible_documents` (sus 4 consumidores).
- **Resumen: "X de 11 críticos subidos"**, no "verificados": hoy la verificación la marca la propia startup. No se menciona el 15% del readiness: no existe en el código.
- **Nombres en inglés** (decisión del dueño), como se usan en la industria. La descripción y el equivalente de LatAm, en español y en trato de tú, en la misma línea (nunca en un tooltip).
- **Catálogo fijo en el código** (`src/lib/dataRoomCatalog.ts`). El servidor guarda la clave sin interpretarla (solo valida su formato). Que lo edite el admin queda para después.
- El miembro también ve la guía y sube, en privado, como en el resto del Data Room (D57).
- **El roadmap compartido no cambia** (decisión del dueño, 2026-12-16): el fondo sigue viendo las tareas pendientes que piden un documento, porque la tarea es del roadmap y no del Data Room. Lo que no ve es el documento sin subir: la tarea le llega sin documento vinculado.

## Análisis de cambio
1. Sentido común: una startup nueva ve qué le van a pedir y por dónde empezar.
2. Clics para subir el pitch deck con el Data Room vacío: antes 6 más tipeo y 4 decisiones (crear carpeta, nombrarla, abrirla, agregar documento, nombrarlo, elegir archivo); ahora 3 (Subir, elegir archivo, Guardar documento).
3. Roles: founder dueño y miembro ven la guía. El fondo no la ve y deja de ver documentos sin subir. Admin: sin pantalla nueva. Persona invitada: sin efecto.
4. Estética: lista con filas y badges del catálogo existente. Descartado precrear 26 filas: abruma, ensucia los datos y las expone al fondo.
5. Coherencia: amplía el alcance con aprobación del dueño (registrada en scope-lanzamiento.md). Mantiene Falta, Subido y Verificado (ADR-0005).

## Pendiente
- "Ya lo tengo" (vincular un documento ya subido con otro nombre) y "No aplica": no están en esta versión.
- Validar el catálogo con un abogado y con uno o dos fondos (lo pide el propio documento del dueño).
