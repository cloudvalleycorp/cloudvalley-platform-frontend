# ADR-0115: El Asistente responde dónde se hace cada cosa

- Fecha: 2026-12-31
- Estado: vigente (excepción al alcance pedida por el dueño)

## Contexto

El Asistente no sabía decir en qué pantalla se cambia algo (por ejemplo, el límite total de conexiones). Frase del dueño: "onda me deberia poder haber dicho lo mismo que vos, corrijamos".

## Decisión

Excepción al alcance de docs/brain/scope-lanzamiento.md: el Asistente responde ubicaciones.

- El mapa (tarea, camino, ruta, roles, condición y permiso de miembro) tiene un archivo compartido y uno por rol, pedido del dueño: "que haya un archivo compartido y uno especifico por rol". Fuentes en `app-map/`, fuera de `public/`: `shared.json` (startup y fondo), `startup.json`, `fund.json` y `admin.json`, sin entradas duplicadas. Cada entrada va en el archivo que corresponde a sus roles; admin nunca comparte entrada.
- `public/app-map.json` se genera con `npm run app-map` a partir de compartido, startup y fondo, y se sirve sin sesión: no lleva entradas, rutas `/admin` ni texto de admin. El build falla si el de `dist` los lleva.
- El backend lee lo publicado, con `shared/app_map.json` de respaldo, y suma siempre las tareas de admin desde `shared/app_map_admin.json` (copia de `app-map/admin.json`). Del mapa publicado ignora toda entrada con rol admin, ruta `/admin` o id de una tarea de admin: no puede aportar ni pisar nada de admin.
- Al cambiar una fuente: `npm run app-map` y copiar `public/app-map.json` a `shared/app_map.json` y `app-map/admin.json` a `shared/app_map_admin.json`. El cambio en admin solo llega con un despliegue de `platform-agent`.
- El mapa debe cubrir toda la plataforma; al 2026-12-31 tiene 166 tareas (13 compartidas, 61 de startup, 43 de fondo y 49 de admin) y faltan pantallas (ver Pendiente) y cada entrada trae `steps` (verbo y rótulo real) y `notes`. El panel respeta los saltos de línea.
- El texto de la respuesta lo arma el servidor según el rol; el frontend solo agrega el botón "Abrir {pantalla}" si `location_route` es una ruta interna conocida.
- Solo tareas con rótulos verificados en el código. Nada de planillas ni integraciones de planillas.
- Una prueba del frontend falla si cambia una ruta o un rótulo sin actualizar el mapa. Corre en el build y la guía se mantiene sola: [ADR-0117](ADR-0117-la-guia-del-asistente-se-mantiene-al-dia-sola.md).

## Análisis de cambio

1. Sentido común: la persona pregunta dónde hacer algo y recibe el camino y un botón; no necesita buscar en el menú.
2. Camino A a B: antes, recorrer menús y pestañas; después, una pregunta y 1 clic.
3. Roles: admin, startup y fondo (dueño y miembro). Cada uno ve solo lo suyo; los permisos se comprueban en el servidor. Mostrar una ubicación no da permiso.
4. Estética: un botón del catálogo debajo de la respuesta. Se descartó un enlace dentro del texto porque el modelo no debe escribir rutas.
5. Coherencia: no cambia permisos ni datos. El mapa publicado es público y solo trae rótulos y rutas de startup y fondo. Cierra el hallazgo A-3 (el mapa publicado mostraba sin sesión pasos y rutas de admin). Límite: las rutas y pantallas de admin siguen estando en el bundle de la aplicación; la autorización se aplica en el servidor.

Orden de despliegue: primero `platform-agent` (funciona con el mapa publicado anterior, del que ignora lo de admin) y después el frontend. Publicar antes el frontend con el backend anterior deja al admin sin sus pasos hasta desplegar.

## Pendiente

Probar en navegador con cada rol, contra el backend que responde `find_location`. Sin mapear: Memoria, planillas, métricas calculadas (constructor), alias y duplicados, alta de organización sin membresía, logo, aceptación legal y restauración de cuenta.
