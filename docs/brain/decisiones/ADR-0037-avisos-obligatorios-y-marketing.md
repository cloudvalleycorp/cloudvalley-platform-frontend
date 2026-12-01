# ADR-0037: Avisos obligatorios y marketing son dos envíos distintos

- Fecha: 2026-11-30
- Estado: vigente (decisión del dueño)
- Secciones afectadas: Admin (exportar contactos)
- Completa: ADR-0034 y ADR-0036. Resuelve PA-15 y PA-17.

## Contexto
La exportación dejaba fuera a quien pidió no recibir correos también en los avisos del servicio, así que un aviso de seguridad no le llegaba. El dueño distingue notificaciones obligatorias, para todos, de las de marketing.

## Decisión
- **Aviso obligatorio del servicio:** a todas las personas con cuenta, también a quien no quiere novedades o pidió no recibir correos. Sin promoción.
- **Novedades y marketing:** solo a quien aceptó, y nunca a quien pidió no recibir correos.
- En los dos quedan fuera las cuentas desactivadas, eliminadas, de prueba, de organizaciones dadas de baja y las que nunca ingresaron.
- Descargar exige haber ingresado hace 15 minutos como máximo.

## Premisa del dueño y su condición
Toda persona que usa la plataforma aceptó los términos (D122). Eso se cumple solo con la aceptación en modo obligatorio (`required`). Por defecto el servidor está en `off`, y si el ajuste no se puede leer no bloquea. Activarlo antes de la primera persona usuaria es requisito de lanzamiento.

## Alternativas descartadas
Un solo envío con una casilla; filtrar el aviso obligatorio por la lista de bajas.

## Consecuencias
Qué correo es obligatorio y cuál es marketing lo debe confirmar quien revise lo legal. Quien envíe elige el tipo y queda registrado.

## Análisis de cambio
1. Sentido común: un aviso de seguridad no puede depender de querer marketing. 2. Clics: se elige el tipo en el mismo diálogo. 3. Roles: solo el admin exporta; founders y fondos reciben según el tipo. 4. Estética: una lista de dos opciones con su explicación, en vez de una casilla ambigua. 5. Coherencia: reemplaza las exclusiones de ADR-0036 y cumple D120.
