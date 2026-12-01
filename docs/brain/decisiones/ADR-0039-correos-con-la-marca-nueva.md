# ADR-0039: Los correos transaccionales usan la marca nueva

- Fecha: 2026-11-30
- Estado: vigente (pedido del dueño en el chat)
- Secciones afectadas: correos transaccionales (plantillas de Resend), todos los roles e invitados sin cuenta

## Contexto
Las plantillas publicadas en Resend usan el sistema anterior (botón rojo, Geist, enlaces azules). Tras el rebranding ya no se parecen al producto.

## Decisión
Los correos siguen `cloudvalley-brand`, con la pantalla de ingreso como referencia: botón de tinta, Inter, enlaces en tinta subrayada, acento solo en el logo, la marca chica en una línea como `BrandMark` (logo de 24 y "CloudValley" de 20 en Instrument Serif cursiva), por pedido del dueño: la marca grande y apilada competía con el título del correo y título como `AuthTitle` (corto en Instrument Serif cursiva, largo en Inter 600). Solo cambia la presentación: textos, variables, asuntos y remitente no cambian. En correo van los valores de los tokens escritos en la plantilla, porque los clientes no leen variables CSS. Solo tema claro.

## Alternativas descartadas
Mantener el botón rojo (el acento está prohibido en botones). Subir el nombre de la marca como imagen (si no carga, queda un ícono roto, como ya pasó).

## Consecuencias
Gmail y Outlook suelen ignorar las fuentes web: allí se ve Georgia cursiva y la fuente del sistema. Publicar en Resend cambia lo que se envía al instante, aunque el rebranding de la aplicación no esté desplegado.

## Análisis de cambio
1. Sentido común: el correo y la pantalla a la que lleva se ven como el mismo producto.
2. Clics: sin cambios.
3. Roles: founder, fondo, admin e invitados reciben el mismo diseño.
4. Estética: se descartó un diseño propio para correo (ADR-0003 manda).
5. Coherencia: cumple ADR-0003 y ADR-0023, y no cambia ADR-0037. Entra al alcance por pedido del dueño.
