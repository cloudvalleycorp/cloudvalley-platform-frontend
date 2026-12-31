# ADR-0021: Integraciones en pestaña propia

- Fecha: 2026-11-29
- Estado: vigente
- Secciones afectadas: Configuración
- Reemplaza: la ubicación de Integraciones definida en ADR-0016 (el resto de ADR-0016 sigue vigente)

## Contexto
Integraciones estaba al final de Mi startup. Hoy solo está Google Sheets y se sumarán más.

## Decisión
Pestaña "Integraciones" en Configuración, visible solo para el dueño de la startup. El enlace ?bloque=integraciones la abre.

## Actualización 2026-12-31
Reemplaza "visible solo para el dueño". La pestaña Integraciones es visible a toda persona con organización (dueño y miembro, startup y fondo); el admin no tiene organización y no la ve. Motivo: el MCP es la integración vigente y debe encontrarse sin ayuda. Integraciones es la casa de todas las integraciones; hoy solo el MCP ("Conexiones de IA", que salió de Mi startup). Las planillas siguen ocultas por `SHEETS_VISIBLE` y no se muestran en la pestaña. Con Premium y, en fondos, T&C publicados hay acción activa; sin ello, explicación y contacto (team@cloudvalley.vc), sin botón. La autorización sigue en el servidor y por rol; la pestaña no concede nada. Sumar otras integraciones sigue fuera del alcance (solo se expone el MCP ya aprobado, D175/D176/D227). Rutas: `?block=integrations`, `?block=ai-connections` y `/settings/conexiones-ia` abren esta pestaña.

## Alternativas descartadas
Dejarla al final de Mi startup: queda bajo el pliegue y crece con cada integración nueva.

## Consecuencias
Cada integración nueva se suma en esta pestaña. Sumar integraciones está fuera del alcance del lanzamiento.

## Análisis de cambio
1. Sentido común: una integración no es un dato de la startup; con pestaña propia se encuentra por su nombre. Pedido del dueño.
2. Clics para llegar desde Configuración: antes 1 (Mi startup) más desplazamiento; después 1, sin desplazamiento.
3. Roles: originalmente solo el dueño; desde 2026-12-31 toda persona con organización (ver Actualización). El admin no la ve.
4. Estética: usa las mismas pestañas; se descartó dejarla como bloque al pie.
5. Coherencia: reemplaza parte de ADR-0016; usa la excepción de ADR-0019.

## Nota (2026-12-31)
Memoria pasa a su propia pestaña, al final, después de Integraciones, por decisión del dueño: la pestaña de la organización se agrandaba. La pestaña solo existe cuando la sección sería visible y el contador de pendientes se mudó a ella. Las rutas `/settings/memoria` y `?block=memory` abren esa pestaña.
