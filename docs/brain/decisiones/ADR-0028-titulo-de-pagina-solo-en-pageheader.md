# ADR-0028: El título de página sale solo de PageHeader

- Fecha: 2026-11-30
- Estado: vigente
- Secciones afectadas: todas, todos los roles

## Contexto
Cada pantalla copiaba a mano el estilo serif del título; las que no lo copiaron (Conexiones y otras) quedaron con el estilo viejo.

## Decisión
PageHeader aplica Instrument Serif cursiva a todos los títulos de página. Las pantallas pasan el texto del título sin estilo propio. Prohibido repetir la tipografía del título en una pantalla. Roadmap lleva descripción fija bajo el título (ADR-0026).

Completado el 2026-11-30: el estilo vive en `PageHeader.module.css` y usa solo tokens (`--font-display`, `--display-sm`, `--leading-tight`, `--tracking-heading`, `--text`). Las cabeceras con una fila propia (Dashboard y editor de reportes) usan la pieza `PageTitle` del mismo archivo. Se descartaron las clases de Tailwind porque `leading-tight` conserva 1.25 y no el token (1.05).

## Alternativas descartadas
Un título con estilo propio en cada pantalla; una variante nueva del componente.

## Consecuencias
Un cambio de marca en el título se hace en un solo lugar. Verificado en 27 pantallas de founder, fondo y admin, en claro y oscuro.

## Análisis de cambio
1. Sentido común: un estilo, un lugar. 2. Clics: sin cambios. 3. Roles: founder, fondo y admin quedan iguales. 4. Estética: se descartó mantener Inter en negrita media en las pantallas sin migrar. 5. Coherencia: aplica ADR-0003 y ADR-0006.
