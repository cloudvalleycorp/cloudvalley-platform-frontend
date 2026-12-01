# ADR-0039: La aceptación de los términos es obligatoria al lanzar

- Fecha: 2026-11-30
- Estado: vigente. Obligatoria por defecto en el servidor (probado en el emulador), sin desplegar
- Secciones afectadas: Acceso, lanzamiento
- Completa: D122 y ADR-0037

## Contexto
El servidor tiene la aceptación apagada por defecto. Con ella apagada, una persona usa la plataforma sin aceptar nada.

## Decisión
La plataforma sale con la aceptación en modo obligatorio (`required`), activada antes de la primera persona usuaria. Es un paso bloqueante del plan de despliegue.

## Condición
El modo obligatorio necesita las versiones y direcciones de los Términos y de la Política de privacidad. Sin ellas el servidor vuelve a `off` sin avisar a quien usa la plataforma. Por eso: primero los textos publicados (los entrega el dueño, PA-18), después se activa, y se verifica con una cuenta de prueba que sin aceptar no se puede avanzar.

## Ajuste del 2026-11-30 (pedido del dueño)
La aceptación queda obligatoria por defecto en el servidor: sin ajuste guardado vale `required`, con versiones 2026-11-30 y las direcciones por defecto de cloudvalley.vc. Un ajuste guardado en off se respeta, y uno ilegible o mal formado sigue sin bloquear (D122). Reemplaza la alternativa que antes se había descartado.
Condición nueva y bloqueante: los textos nuevos deben estar publicados en esas direcciones ANTES de desplegar. El 2026-11-28 apuntaban a plantillas ajenas: si se despliega así, las personas aceptan textos que no son de CloudValley.

## Alternativas descartadas
Dejarla solo como paso manual del despliegue (se puede olvidar).

## Consecuencias
No se lanza sin textos publicados. Verificar el modo después de cada cambio de textos.

## Análisis de cambio
1. Sentido común: lo obligatorio se exige en el servidor. 2. Clics: una casilla al entrar por primera vez. 3. Roles: founder y fondo; el admin queda exento como hoy. 4. Estética: sin cambios. 5. Coherencia: D122 y ADR-0037.
