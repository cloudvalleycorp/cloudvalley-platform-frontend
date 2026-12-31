# Configuración

- Propósito: Ajustar mi cuenta y mi organización.
- Pregunta que responde: ¿Dónde cambio esto?
- Acción principal: Guardar cambios.
- Muestra: Pestañas Mi cuenta, Mi startup o Mi organización, Integraciones (toda persona con organización; hoy "Conectar con Claude", planillas ocultas) y Memoria al final (solo cuando la sección aplica; lleva el contador de pendientes).
- Conectar con Claude (ronda 6, 2026-12-31): dos tarjetas lado a lado, Conectar (Abrir Claude, pasos una vez, dirección de respaldo) y Qué puedes hacer con Claude; debajo Tus conexiones y, solo dueños, Quién puede conectar. Sin Premium la startup ve la tarjeta de Premium sin dirección ni pasos; el fondo nunca ve plan. Detalle y textos en `docs/flows/memoria.md` 3.8 y `src/lib/memoryText.ts`.
- NO muestra, y por qué: Cohort y año (son del fondo).
- Estados: carga, vacío, con datos, error y sin acceso. Falta inventariarlos en pantalla.
- Decisiones: [ADR-0016](../decisiones/ADR-0016-configuracion-en-pestanas.md), [ADR-0017](../decisiones/ADR-0017-taxonomia-en-desplegables.md), [ADR-0018](../decisiones/ADR-0018-eliminacion-de-cuenta.md), [ADR-0019](../decisiones/ADR-0019-pestanas-fuera-del-catalogo.md), [ADR-0021](../decisiones/ADR-0021-integraciones-en-pestana-propia.md). Memoria pasó a pestaña propia el 2026-12-31 por decisión del dueño (la pestaña de la organización se agrandaba); nota en ADR-0021. Además aplican ADR-0002, 0003, 0004, 0006 y 0020.
- Roles: ver la matriz en [roles.md](../roles.md).
- Migración: Pestañas aplicadas; sin veredicto del reviewer al 2026-11-29.

Propósito, pregunta y acción son propuesta inicial sin confirmar por el dueño, salvo lo que cite una ADR.

- Clientes de IA: hoy el producto solo habilita Claude. Los textos de procedencia de Memoria dicen "esta conexión" para no afirmar qué cliente la hizo (el nombre lo declara la propia app); "Claude" queda donde invita a actuar (Abrir Claude, Pídele a Claude, capacidades, plan).
