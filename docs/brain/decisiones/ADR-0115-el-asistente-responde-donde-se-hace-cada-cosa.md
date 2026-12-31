# ADR-0115: El Asistente responde dónde se hace cada cosa

- Fecha: 2026-12-31
- Estado: vigente (excepción al alcance pedida por el dueño)

## Contexto

El Asistente no sabía decir en qué pantalla se cambia algo (por ejemplo, el límite total de conexiones). Frase del dueño: "onda me deberia poder haber dicho lo mismo que vos, corrijamos".

## Decisión

Excepción al alcance de docs/brain/scope-lanzamiento.md: el Asistente responde ubicaciones.

- El frontend publica `public/app-map.json` (tarea, camino, ruta, roles, condición y permiso de miembro). El backend lo lee publicado, con una copia incluida de respaldo.
- El mapa debe cubrir toda la plataforma; al 2026-12-31 tiene 134 tareas y faltan pantallas (ver Pendiente) y cada entrada trae `steps` (verbo y rótulo real) y `notes`. El panel respeta los saltos de línea.
- El texto de la respuesta lo arma el servidor según el rol; el frontend solo agrega el botón "Abrir {pantalla}" si `location_route` es una ruta interna conocida.
- Solo tareas con rótulos verificados en el código. Nada de planillas ni integraciones de planillas.
- Una prueba del frontend falla si cambia una ruta o un rótulo sin actualizar el mapa.

## Análisis de cambio

1. Sentido común: la persona pregunta dónde hacer algo y recibe el camino y un botón; no necesita buscar en el menú.
2. Camino A a B: antes, recorrer menús y pestañas; después, una pregunta y 1 clic.
3. Roles: admin, startup y fondo (dueño y miembro). Cada uno ve solo lo suyo; los permisos se comprueban en el servidor. Mostrar una ubicación no da permiso.
4. Estética: un botón del catálogo debajo de la respuesta. Se descartó un enlace dentro del texto porque el modelo no debe escribir rutas.
5. Coherencia: no cambia permisos ni datos. El mapa es público: solo trae rótulos y rutas que ya están en el bundle.

## Pendiente

Probar en navegador con cada rol, contra el backend que responde `find_location`. Sin mapear: Memoria, planillas, métricas calculadas (constructor), alias y duplicados, alta de organización sin membresía, logo, aceptación legal y restauración de cuenta.
