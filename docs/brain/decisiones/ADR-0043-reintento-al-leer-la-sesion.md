# ADR-0043: Un corte breve al leer la sesión se reintenta solo

- Fecha: 2026-12-04
- Estado: vigente (decisión del dueño: "Hace ambos")
- Secciones afectadas: Acceso (carga inicial de la sesión, todos los roles)

## Contexto
El 2026-12-04, entre las 10:25 y las 10:27 (hora local), la puerta de entrada de la API devolvió seis 503 (`no_healthy_upstream`) en `get-session`, desde un PC y un teléfono. La función no registró esas peticiones. No se determinó la causa de fondo. La plataforma mostraba "No pudimos comprobar tu sesión" al primer fallo.

## Decisión
La lectura inicial de la sesión reintenta hasta dos veces (espera 1 s y 3 s) solo cuando no hay respuesta o llega 502, 503 o 504. Un 401, un 403 o un 500 se muestran de inmediato. Si el fallo persiste, se muestra la pantalla de siempre con "Reintentar". Además se crea una verificación de disponibilidad de la API en Google Cloud con aviso por correo.

## Alternativas descartadas
- Una instancia siempre activa: tiene costo fijo y, por lo que muestran los registros, probablemente no habría evitado este error.
- Reintentar cualquier error: repetir un 401 o un 500 no cambia el resultado y retrasa el aviso.

## Consecuencias
Un corte de segundos no se ve. Un corte de minutos sí, y lo debe detectar la alerta. La pantalla de carga puede durar hasta unos 4 segundos más antes del aviso.

## Análisis de cambio
1. Sentido común: lo que se arregla solo no debe pedirle nada a la persona. 2. Clics: de uno a cero en un corte breve. 3. Roles: todos. 4. Estética: sin cambios. 5. Coherencia: mantiene la regla de que no comprobar la sesión no es no tenerla.
