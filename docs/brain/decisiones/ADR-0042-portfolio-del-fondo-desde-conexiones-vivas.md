# ADR-0042: El portfolio que ve el fondo sale de las conexiones vivas

- Fecha: 2026-12-01
- Estado: vigente (decisión del dueño: "vamos con la opción A")
- Secciones afectadas: Data Room, Portfolio, Resumen, Tareas, Reportes y Requisitos del fondo; selectores y conteos de startups
- Relacionada con: ADR-0038 (revocar) y ADR-0041 (guardián de startup)

## Contexto
El fondo veía en el Data Room "2 startups conectadas" y las listaba en el selector, mientras Conexiones mostraba 0 activas. La lista salía de una copia (`portfolio_company_ids` y `_names`) que viaja en el token de sesión y se guarda en la cuenta, y que solo se recalcula al conectar o decidir una conexión. Las bajas de una organización o de una cuenta no la tocaban, y el token la conserva hasta 8 horas. El servidor sí rechazaba los datos de esas startups (403): lo falso eran los nombres, los conteos y la etiqueta "Conectada".

## Decisión
La sesión entrega el portfolio desde las conexiones activas de hoy. Los ids, los nombres y la lista con logos salen de una sola lectura, con el mismo orden (por nombre), y el frontend toma los ids y nombres de esa lista. Una startup desconectada o dada de baja deja de verse de inmediato, y una recién conectada aparece sin renovar la sesión. Ninguna pantalla vuelve a los arreglos viejos si la lista viva viene vacía.

## Alternativas descartadas
- Limpiar a mano la copia en la base: trata el síntoma y se repite con cada baja.
- Recalcular la copia en cada ruta que termina conexiones: tres copias de la misma lógica y una cuarta que se puede olvidar.

## Consecuencias
La copia en la cuenta ya no es una fuente de lo que se muestra. Sigue existiendo como candidato en algunos endpoints que revalidan la conexión viva antes de devolver datos, y se puede retirar más adelante. Un fondo con muchas startups hace una consulta por sesión: el tope por fondo es 100 conexiones.

## Análisis de cambio
1. Sentido común: lo que se muestra sale de la misma fuente que decide el acceso. 2. Clics: iguales. 3. Roles: solo el fondo; startup y admin no cambian. 4. Estética: sin cambios visuales. 5. Coherencia: no contradice decisiones vigentes.
