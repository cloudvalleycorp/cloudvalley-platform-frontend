# ADR-0036: Exportar contactos desde Admin, Usuarios

- Fecha: 2026-11-30
- Estado: vigente (aprobada por el dueño)
- Secciones afectadas: Admin
- Completa: ADR-0034. Sale del backlog BL-11.

## Contexto
El dueño quiere contactar a las personas sin usar una terminal. Un archivo con correos se puede filtrar: hay que saber quién lo sacó, cuántos contactos tenía y a quiénes incluía.

## Decisión
Botón "Exportar contactos" en Admin, Usuarios. Solo admin (lo exige el servidor). Pide motivo (10 a 500 caracteres). Opciones: rol, solo quienes aceptaron novedades (marcada por defecto) y, si hay filas seleccionadas en la tabla, solo esas personas. Quedan fuera siempre las cuentas desactivadas o eliminadas, las sin correo y las direcciones dadas de baja. Máximo 10 exportaciones por hora y por admin.
Cada exportación registra, antes de entregar el archivo: quién (id del admin), cuándo, motivo, filtros, cuántos y a quiénes (ids de cuenta, sin correos ni nombres) en `contact_exports` y `contact_export_recipients` (base core; ver los ajustes de abajo). Sin registro no hay archivo.

## Ajustes tras la revision de seguridad (2026-11-30)
- El comando scripts/exportar_contactos.py solo funciona con el emulador: con datos reales no existe otro camino que el boton, que registra.
- El registro guarda tambien el correo del admin y una huella de cada correo incluido, y el log dice el id de exportacion, la cantidad y el admin.
- El id de la exportacion va en el nombre del archivo y en cada fila. El ";" se reemplaza para que una planilla no ejecute formulas. Plazo del gateway: 60 s.
- Alcance del registro: cubre las exportaciones del boton. La pantalla de Usuarios ya mostraba los correos al admin y eso no queda registrado (conducta previa).
- Un archivo descargado no se puede revocar ni actualizar, y quien lo renombre o le quite la columna puede ocultar su origen.

## Alternativas descartadas
Solo el comando de terminal; guardar correos en el registro (duplica datos personales); un historial en pantalla (no pedido).

## Consecuencias
El registro se consulta hoy en la base de datos: no hay pantalla de historial. Sale con el despliegue de manage-users (el servidor antes que el frontend). La misma regla de quién entra la usa scripts/exportar_contactos.py (shared/contacts_export.py).

## Análisis de cambio
1. Sentido común: sin forma de contactar no se puede avisar. 2. Clics: botón, motivo y descargar. 3. Roles: solo admin; founder y fondo reciben 403. Las personas incluidas quedan registradas. 4. Estética: botón secundario junto a "Nuevo usuario" y el diálogo con motivo que ya usa el admin. 5. Coherencia: D120, ADR-0034; la función es nueva y el dueño la aprobó.
