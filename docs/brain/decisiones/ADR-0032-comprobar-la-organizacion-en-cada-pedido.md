# ADR-0032: La organización se comprueba en cada pedido autenticado

- Fecha: 2026-11-30
- Estado: vigente (aprobada por el dueño)
- Secciones afectadas: todo el servidor (acceso y sesión)
- Completa: ADR-0027 (SEC-007)

## Contexto
La regla de seguridad SEC-007 impide operar dentro de una organización dada de baja aunque la desvinculación haya quedado a medias. Eso agrega una lectura por pedido, que una prueba del control de solo lectura prohibía, y un fallo de esa lectura respondía 500.

## Decisión
Se mantiene la protección y se acepta una lectura puntual de la organización en cada pedido autenticado (founder y fondo; el admin no). Si esa lectura falla, el servidor no deja operar y responde 503 reintentable, también en las lecturas. El interruptor de emergencia del plan apaga la compuerta del plan, pero no esta comprobación de seguridad.

## Alternativas descartadas
Confiar solo en la desvinculación de miembros (deja una ventana si queda a medias); dejar pasar las lecturas si la comprobación falla.

## Consecuencias
Costo: una lectura más de Firestore por pedido autenticado de founder y fondo. Si Firestore no puede leer la organización, esos usuarios reciben 503 en todo. Las pruebas del control de solo lectura se alinearon.

## Análisis de cambio
1. Sentido común: una organización dada de baja no debe seguir operando por un fallo a medias. 2. Clics: sin cambios. 3. Roles: founder y fondo; admin exento. 4. Estética: no aplica. 5. Coherencia: completa ADR-0027 y no cambia la compuerta del plan.
