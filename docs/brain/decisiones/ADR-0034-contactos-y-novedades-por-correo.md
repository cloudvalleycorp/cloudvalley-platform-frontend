# ADR-0034: Contactos, avisos y novedades por correo

- Fecha: 2026-11-30
- Estado: vigente, salvo el uso del comando con datos reales (reemplazado por ADR-0036: solo el botón del admin)
- Secciones afectadas: Acceso (aceptación legal), Configuración, operación
- Resuelve: PA-13. Usa D120.

## Contexto
No hay base de contactos en Resend: el servidor solo envía correos uno por uno. El dueño necesita poder contactar a las personas. La pantalla de aceptación había perdido la casilla de novedades.

## Decisión
1. La pantalla de aceptar los términos ofrece otra vez "novedades por correo": casilla aparte, opcional y sin marcar. Su texto viene del servidor. No se muestra a quien ya aceptó. Sigue también en Configuración y en la invitación del fondo.
2. Para contactar se exporta un archivo con `scripts/exportar_contactos.py` (repo del servidor, solo lectura) y se sube a Resend a mano. Columnas: correo, nombre, rol, organización, si es dueño y si aceptó novedades. Quedan fuera las cuentas desactivadas o eliminadas, las sin correo y las direcciones que pidieron no recibir correos.
3. Dos usos que no se mezclan: avisos del servicio (sin promoción) a la lista completa; novedades y comunicaciones comerciales solo con `--solo-novedades` y siempre con opción de baja.

## Cómo se usa
- El archivo tiene datos personales: va fuera del repositorio (el script lo exige), no se comparte y se genera de nuevo antes de cada envío. Uno viejo puede incluir a quien ya se dio de baja o eliminó su cuenta.
- Contra datos reales pide `--confirmar-proyecto cloudvalley-platform` y autorización del dueño en ese momento.
- Una baja pedida en Resend no vuelve sola a la plataforma: hay que registrarla en la lista de correos del admin.

## Alternativas descartadas
Sincronizar con Resend de forma automática antes del lanzamiento (backlog BL-10): hay que mantener las bajas en los dos lados, borrar en Resend a quien elimine su cuenta y revisar que la política de privacidad lo cubra. Dejar la casilla solo en Configuración: casi nadie la activaría.

## Consecuencias
La exportación es manual. Los textos legales y la separación entre aviso y comunicación comercial los debe confirmar quien revise lo legal. No se verificaron los límites del plan de Resend.

## Análisis de cambio
1. Sentido común: sin una forma de contactar no se puede avisar de nada. 2. Clics: aceptar los términos no suma pasos obligatorios; la casilla es opcional. 3. Roles: founder, fondo y personas invitadas al aceptar; el admin opera la exportación. 4. Estética: casilla del catálogo bajo la de términos; se descartó una pantalla aparte. 5. Coherencia: cumple D120 y no cambia la casilla obligatoria (D122, D129).
