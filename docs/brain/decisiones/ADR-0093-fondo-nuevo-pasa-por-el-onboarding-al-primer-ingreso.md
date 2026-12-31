# ADR-0093: El dueño de un fondo nuevo pasa una vez por el onboarding al primer ingreso

- Fecha: 2026-12-31
- Estado: vigente en código (aprobado por el dueño en el chat el 2026-12-31); falta publicar
- Origen: el dueño del producto hizo el primer ingreso de un fondo y no se le pidió completar los datos ni pasó por el onboarding. Mensajes: "hice el login por primera vez del fondo y no me pidio completar los datos ni el onboarding, corrijamos esto urgente" y "hagamos todo eso".
- Secciones afectadas: Resumen del fondo (`/overview`), onboarding del fondo (`/onboarding`)
- Revisiones: `ux-critic` (AJUSTAR, ajustes aplicados), `product-architect-ux` (AJUSTAR), `design-reviewer` (aprobado con P2, aplicados P2-1 y P2-2)

## Problema
El dueño de una startup recién creada va al onboarding (`OnboardingRedirect`). El dueño de un fondo no tenía equivalente: el onboarding del fondo solo se alcanzaba por la fila "Completa el perfil", y esa fila no se mostraba cuando el fondo no tenía startups, que es el caso de un fondo nuevo.

## Decisión
En el primer ingreso del dueño de un fondo nuevo (sin startups conectadas, con vertical y descripción vacías y sin onboarding visto), `/overview` lo lleva una sola vez al onboarding del fondo (`/onboarding?next=/overview`). Después:
- El "visto" se recuerda en ese navegador (`localStorage`, con respaldo en memoria si no deja escribir). Se marca al mostrarse la pantalla del onboarding, así que cualquier salida (botón, enlace, otra pestaña) evita un rebote.
- El perfil pendiente se retoma con la fila "Completa el perfil", con y sin startups (sin startups va debajo del vacío, que sigue siendo la acción principal).
- Mientras se lee el perfil, el Resumen vacío muestra una carga en lugar del vacío, para no mostrar un instante un botón que se pulsaría antes del salto.
- Con requisitos fallidos y perfil vacío se muestra igual el paso 1; los avisos de error del onboarding traen "Ir al inicio".
- Reemplaza la fila en `/overview` de la spec 6.12 para este caso. Servidor, miembros y demás roles no cambian.

No redirige si hay startups conectadas, si algún campo del perfil está cargado, si ya se vio el onboarding, si se descartó la fila, si el usuario es miembro (no dueño) o si el perfil no se pudo leer.

## Análisis de cambio
1. Sentido común: quien abre un fondo nuevo ve primero qué datos faltan, como en la startup.
2. Clics: antes 1 a "Invitar startup". Ahora 2 la primera vez ("Completar después" y "Invitar startup") y 1 después.
3. Roles: dueño del fondo, afectado. Miembro del fondo, admin, startups y persona invitada: sin cambio.
4. Estética: sin pantallas ni componentes nuevos; reutiliza el onboarding, la fila y `LoadingState`. Sin texto visible nuevo.
5. Coherencia: corrige un caso de la spec 6.12 sin ampliar alcance (flujo existente que no se alcanzaba).

## Efectos
- **Migración:** los fondos existentes sin startups y con el perfil vacío (incluido el demo) pasan una vez por navegador por el onboarding.
- **Límites:** el "visto" es por navegador; en otro dispositivo se ofrece otra vez. Guardarlo en el servidor queda en backlog.

## Alternativa descartada
Solo mostrar la fila también sin startups: el dueño no se enteraba de que faltaba completar el perfil al primer ingreso.
