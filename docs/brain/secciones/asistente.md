# Asistente

- Propósito: Consultar datos y proponer cambios que la persona confirma.
- Pregunta que responde: ¿Qué me dicen mis datos?
- Acción principal: Preguntar.
- Muestra: Conversación (D87).
- NO muestra, y por qué: No se sugiere si no está disponible.
- Estados: carga, vacío, con datos, error y sin acceso. Falta inventariarlos en pantalla.
- Decisiones: [ADR-0011](../decisiones/ADR-0011-tu-plan-contenido.md), [ADR-0012](../decisiones/ADR-0012-planes-en-el-lanzamiento.md). Además aplican ADR-0002, 0003, 0004, 0006 y 0020.
- Guía de ubicaciones (`app-map/`): [ADR-0115](../decisiones/ADR-0115-el-asistente-responde-donde-se-hace-cada-cosa.md) y [ADR-0117](../decisiones/ADR-0117-la-guia-del-asistente-se-mantiene-al-dia-sola.md). Se comprueba en el build y la mantiene el agente `app-map-keeper`.
- Roles: ver la matriz en [roles.md](../roles.md).
- Migración: Sin migración asignada al 2026-11-29.

Propósito, pregunta y acción son propuesta inicial sin confirmar por el dueño, salvo lo que cite una ADR.
