# ADR-0063: El PDF del reporte se arma con un layout probado en WeasyPrint

- Fecha: 2026-12-06
- Estado: vigente (corrige el defecto del layout de ADR-0051 con el motor real del backend; sin tokens nuevos)
- Secciones afectadas: Reporting (PDF de la startup y del fondo), vista del fondo, gráficos

## Contexto
El ejemplo del PDF daba 5 páginas en WeasyPrint 70 en lugar de 4: la grilla de seis tarjetas no entraba y el pie con `margin-top: auto` no bajaba. El "Página n de N" del pie ya no coincidía con el PDF real.

## Decisión
- Las filas de tarjetas son tablas de tres celdas de ancho fijo (el grid y el flex de WeasyPrint calculan mal el alto de una fila). El pie va en posición absoluta, al fondo.
- Cuántas filas entran en una slide lo decide `reportPdf.ts` (alturas estimadas); el total de páginas del pie es siempre el real. Criterio de aceptación: páginas del PDF igual a "de N" en todos los casos, verificado con WeasyPrint 70.
- Una cifra se separa de su unidad: la cifra en la serif con tres escalones (`--display-md`, `--display-sm`, `--text-xl`), la unidad libre en Inter y puede bajar de línea. Un código de moneda va antes de la cifra ("USD 84.000"), como en pantalla.
- La nota de sección es texto simple, va en la última slide de la sección, y no se deja una tarjeta sola en una slide.
- `@page { size }` se toma de `--pdf-w` y `--pdf-h` del tokens.css incrustado y falla si faltan.
- Por ADR-0056: en modo "Con datos actualizados" el pie dice "Datos actualizados al <fecha>"; el PDF usa el formato numérico de la startup; la startup no exporta mientras se calcula ni si el cálculo falla; el fondo no exporta métricas de campos crudos (FIELD*) cuyo cálculo falló, y lo explica.

## Alternativas descartadas
- Seguir con grid y ajustar medidas a mano: se desfasa con cada cambio de fuente.
- Medir el alto real en el navegador: el motor del PDF no es el navegador.

## Análisis de cambio
1. Sentido común: un "de N" que no coincide con el PDF es un defecto visible. 2. Clics: sin cambio. 3. Roles: startup y fondo ven el mismo PDF. 4. Estética: más aire; alternativa descartada, tarjetas más densas. 5. Coherencia: extiende ADR-0051 y ADR-0056; sin tokens nuevos.
