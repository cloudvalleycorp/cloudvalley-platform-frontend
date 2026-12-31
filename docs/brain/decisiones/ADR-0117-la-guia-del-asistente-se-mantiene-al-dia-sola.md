# ADR-0117: La guía del Asistente se mantiene al día sola

- Fecha: 2026-12-31
- Estado: vigente (pedido del dueño; completa la ADR-0115)

## Contexto

La guía del Asistente (`app-map/`, ADR-0115) se desactualiza con cada función o rediseño. La prueba `src/lib/appMap.test.ts` no corría en el build ni en CI. Pedido del dueño: que se actualice de ser necesario con cada despliegue, que se active sola y que no tenga que recordarlo.

## Decisión

Dos capas, ninguna depende de la memoria de una persona.

1. **Build.** `npm run build` corre primero solo `src/lib/appMap.test.ts` (`scripts/app-map/check-guide.mjs`) y después `vite build`. Si la guía no coincide, no hay build ni publicación. Salida de urgencia: `[skip-guide]` en el mensaje del commit que publica (Vercel lo entrega en `VERCEL_GIT_COMMIT_MESSAGE`); imprime un aviso y deja deuda por cerrar.
2. **Trabajo con Claude.** El hook `.claude/hooks/app-map-guard.mjs` (evento Stop, en el workspace) revisa los worktrees del frontend. Si en la sesión cambiaron `src/pages`, `src/components` o `src/App.tsx` y la guía no se actualizó ni se marcó revisada para ese contenido, bloquea el cierre y pide lanzar el agente `app-map-keeper`. También bloquea si `app-map/admin.json` cambió y ninguna copia del backend coincide. Ante un error propio deja pasar y avisa.

`app-map-keeper` actualiza las fichas citando el código que las respalda, regenera `public/app-map.json`, sincroniza las copias del backend y avisa que hay que desplegar `platform-agent`. "Revisado, sin cambios" se guarda como huella del contenido en `.claude/state/app-map-guard.json` (local, fuera de Git).

## Análisis de cambio

1. Sentido común: una guía que manda a un botón que ya no existe es peor que no tenerla. La comprobación corre donde se publica y donde se programa.
2. Camino A a B: antes, acordarse de actualizar (depende del dueño); después, cero pasos: el build falla o el cierre lo pide solo.
3. Roles: no cambia lo que ve nadie. La separación de la ADR-0115 se mantiene (nada de admin en lo publicado).
4. Estética: sin cambios de interfaz.
5. Coherencia: se descartó correr toda la suite en el build (lenta y frenaría publicaciones por causas ajenas), actualizar la guía sin revisión desde un proceso automático (podría inventar funciones) y `prebuild` (queda implícito).

## Lo que no cubre

- **Cambios de comportamiento sin cambio de ruta ni rótulo** (un paso nuevo, otro permiso, otra condición): el build no los ve. Solo los puede ver `app-map-keeper` al leer el diff.
- **Cambios hechos fuera de Claude** (a mano, otra herramienta, la web de GitHub): solo queda la prueba del build.
- **Sesiones de Claude abiertas solo dentro de un repo**: el hook vive en el workspace.
- **Admin:** la ficha de admin llega a producción solo al desplegar `platform-agent`; el build del frontend no lo comprueba.
- El hook mira cambios hechos desde que empezó la sesión, también los de otra sesión en paralelo, y no sabe cuáles se van a publicar.
- La marca de "revisado" es local: no viaja con la rama.
- El hook ignora los worktrees sin `app-map/` (ramas anteriores a la guía) y las pantallas que ya son iguales a las de `origin/main`. En esas ramas solo actúa la prueba del build al integrarlas, con el mismo límite de arriba sobre cambios sin rótulo.
