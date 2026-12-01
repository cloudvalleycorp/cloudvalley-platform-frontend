# ADR-0026: Toda sección lleva su descripción bajo el título

- Fecha: 2026-11-30
- Estado: vigente
- Secciones afectadas: Data Room, Resumen y Portfolio del fondo, y las demás

## Contexto
Data Room, el Data Room del fondo, el Resumen y el Portfolio solo mostraban un conteo bajo el título y la descripción desaparecía justo cuando la pantalla estaba vacía.

## Decisión
Toda sección tiene bajo su título una descripción fija de una línea que dice para qué sirve. El conteo, si existe, se agrega después de la descripción y nunca la reemplaza. Aplicado en esas cuatro pantallas. Pendientes de revisar: Dashboard (solo saludo y fecha) y Roadmap (solo la etapa).

## Alternativas descartadas
Mostrar la descripción solo cuando hay datos.

## Consecuencias
Cada pantalla repite el patrón. design-reviewer lo verifica.

## Análisis de cambio
1. Sentido común: una persona nueva necesita saber para qué sirve la pantalla, sobre todo cuando está vacía. 2. Clics: sin cambios. 3. Roles: founder y fondo. 4. Estética: es texto secundario existente; se descartó una ilustración. 5. Coherencia: complementa ADR-0024 y la regla 6 de la voz.
