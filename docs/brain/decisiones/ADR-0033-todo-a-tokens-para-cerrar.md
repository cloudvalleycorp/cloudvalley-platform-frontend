# ADR-0033: Todo a tokens es requisito de cierre

- Fecha: 2026-11-30
- Estado: vigente (requisito del dueño)
- Secciones afectadas: todas, todos los roles
- Corrige: ADR-0025, punto 1, en lo que mandaba al backlog las clases sin token

## Contexto
Varias secciones se dieron por migradas con clases viejas todavía en uso: 923 líneas en 158 archivos según lint:styles el 2026-11-30.

## Decisión
El rebranding se cierra solo cuando lint:styles queda en 0, sin valores escritos a mano ni clases viejas. Única excepción: los colores del PDF y de las series de gráficos (BL-04). Al final se activa la configuración estricta de Tailwind para que no vuelvan.

Avance del 2026-11-30: primer cambio automático (756 reemplazos en 109 archivos); lint:styles pasa de 923 a 510 líneas. En 50 capturas antes y después, 38 sin cambios visibles y el resto con diferencias de pocos píxeles y el texto secundario en oscuro, como se aprobó.

## Alternativas descartadas
Cerrar con las clases viejas porque se ven bien y pasan contraste.

## Consecuencias
El cierre incluye componentes base, Admin, Configuración, Tu plan, Asistente y estilos globales.

## Análisis de cambio
1. Sentido común: si los nombres viejos siguen vivos, el sistema no es único. 2. Clics: sin cambios. 3. Roles: todos. 4. Estética: no cambia el diseño, cambia de dónde salen los valores; donde falte un token se agrega al skill. 5. Coherencia: aplica ADR-0003, ADR-0006 y ADR-0009.
