# ADR-0025: Criterio de cierre del rebranding del frontend

- Fecha: 2026-11-30
- Estado: vigente (aprobada por el dueño)
- Secciones afectadas: todas

## Contexto
El rebranding se extendió: nueve agentes en paralelo agotaron el límite de uso y compartían un solo navegador.

## Decisión
1. Una sola ronda de revisión por sección: se corrigen P0 y P1; P2 y P3 van al backlog.
2. Máximo 2 agentes a la vez.
3. Un solo lote para design-system-architect: tokens de ancho, título de EmptyState, cierre de diálogos y encabezado serif.
4. Las pruebas que fallan se clasifican en viejas (se actualizan) y reales (se corrigen). Ninguna se oculta con skip.
5. Lo que no es P1 queda en el alcance cerrado (BL-08, Premium, paleta de gráficos).
6. Orden: Conexiones y Fondo, luego Data Room y Roadmap, luego Admin; revisión de lo ya migrado; Configuración, Tu plan y Asistente con cambios mínimos; recorrido final con cada rol, pruebas completas, brain y commit.

## Alternativas descartadas
Rondas de revisión hasta aprobar sin límite; lanzar todas las secciones a la vez.

## Consecuencias
Algún hallazgo P2 o P3 se queda sin corregir en el lanzamiento y se anota en el backlog.

## Análisis de cambio
1. Sentido común: sin tope, el cierre no llega.
2. Clics: sin cambios.
3. Roles: todos, igual trato.
4. Estética: sin cambios; se priorizan los defectos que bloquean.
5. Coherencia: ajusta ADR-0010 (revisión obligatoria) con un tope de una ronda; ADR-0002 sigue vigente.
