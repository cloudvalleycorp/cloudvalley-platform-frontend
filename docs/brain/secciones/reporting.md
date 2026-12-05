# Reporting

- Propósito: Armar y compartir reportes.
- Pregunta que responde: ¿Qué le envío a mi fondo y lo vio?
- Acción principal: Crear o enviar un reporte.
- Muestra: Reportes, estado y vistas.
- NO muestra, y por qué: Recordatorio al fondo (BL-02).
- Estados: carga, vacío, con datos, error y sin acceso. Falta inventariarlos en pantalla.
- Decisiones: [ADR-0014](../decisiones/ADR-0014-estados-sin-accion.md) y [ADR-0046](../decisiones/ADR-0046-miembro-gestiona-sus-borradores.md). Además aplican ADR-0002, 0003, 0004, 0006 y 0020.
- Miembro de la startup (ADR-0046, 2026-12-05, interpretación provisional): crea, ve, edita y elimina los borradores de Reporte que creó. No modifica ni elimina los de otras personas y nunca elimina un Reporte publicado o con un compartido activo. Publica y comparte solo con el interruptor `publish` (D72). El servidor lo aplica y el Asistente no tiene más permisos que el usuario. Sin confirmar: alcance de "su info" (PA-21) y detalle de implementación (PA-22).
- Roles: ver la matriz en [roles.md](../roles.md).
- Migración: En migración al 2026-11-29.

Propósito, pregunta y acción son propuesta inicial sin confirmar por el dueño, salvo lo que cite una ADR.
