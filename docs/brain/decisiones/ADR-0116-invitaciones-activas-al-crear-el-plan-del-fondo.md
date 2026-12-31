# ADR-0116: El plan de un fondo nace con las invitaciones de startups activas

- Fecha: 2026-12-31
- Estado: vigente (cambio de regla pedido por el dueño; sin publicar)

## Contexto

El interruptor `fund_plans.invitations_enabled` nacía apagado y lo encendía el admin fondo por fondo (D130). El dueño pidió que los fondos nuevos tengan las invitaciones activas ("corrijamos urgente").

## Decisión

Todo plan de fondo nuevo (alta manual del admin, canje de un enlace con plan y primer plan cargado desde el panel) nace con `invitations_enabled` en `true`.

- Un `false` explícito del admin se respeta y las actualizaciones posteriores no lo encienden.
- Excepción: un fondo Premium sin el cupo de IA de las startups cubiertas cargado nace apagado.
- No se migran los fondos existentes: se encienden a mano desde Admin.
- El fondo registrado por autoservicio no tiene plan hasta que el equipo lo activa (D115); hasta entonces no puede invitar.
- El interruptor global `platform_settings/fund_invitations.enabled` sigue mandando por encima, y también el tope de conexiones del fondo y el tope diario de envíos.

## Relación con decisiones anteriores

- D116: el enlace reutilizable del fondo no entra por este cambio. Solo cambian las invitaciones por correo. Sigue abierta la pregunta al dueño sobre ese enlace.
- D130: el interruptor global no cambia; el paso manual por fondo deja de ser necesario para los planes nuevos.

## Análisis de cambio

1. Sentido común: un fondo con plan activo puede invitar sin pedir que le enciendan nada.
2. Camino A a B: antes, pedirlo al equipo y esperar; después, Conexiones e "Invitar startups".
3. Roles: invita el dueño del fondo; el permiso se comprueba en el servidor. El admin puede apagarlo.
4. Estética: sin pantallas nuevas.
5. Coherencia: no toca permisos ni datos existentes; queda auditado en `plan_changes`.

## Pendiente

Comprobar en producción (solo lectura) el interruptor global, las definiciones de créditos de IA que exige la invitación y qué fondos existentes siguen apagados. Probar en navegador tras publicar.
