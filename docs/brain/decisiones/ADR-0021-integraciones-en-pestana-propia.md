# ADR-0021: Integraciones en pestaña propia

- Fecha: 2026-11-29
- Estado: vigente
- Secciones afectadas: Configuración
- Reemplaza: la ubicación de Integraciones definida en ADR-0016 (el resto de ADR-0016 sigue vigente)

## Contexto
Integraciones estaba al final de Mi startup. Hoy solo está Google Sheets y se sumarán más.

## Decisión
Pestaña "Integraciones" en Configuración, visible solo para el dueño de la startup. El enlace ?bloque=integraciones la abre.

## Alternativas descartadas
Dejarla al final de Mi startup: queda bajo el pliegue y crece con cada integración nueva.

## Consecuencias
Cada integración nueva se suma en esta pestaña. Sumar integraciones está fuera del alcance del lanzamiento.

## Análisis de cambio
1. Sentido común: una integración no es un dato de la startup; con pestaña propia se encuentra por su nombre. Pedido del dueño.
2. Clics para llegar desde Configuración: antes 1 (Mi startup) más desplazamiento; después 1, sin desplazamiento.
3. Roles: solo el dueño la ve. Miembro, fondo y admin no cambian.
4. Estética: usa las mismas pestañas; se descartó dejarla como bloque al pie.
5. Coherencia: reemplaza parte de ADR-0016; usa la excepción de ADR-0019.
