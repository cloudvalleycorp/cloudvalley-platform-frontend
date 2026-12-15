# ADR-0091: El Overview de Métricas elige el mes y compara como el Dashboard

- Fecha: 2026-12-15
- Estado: vigente (aprobado por el dueño en el chat el 2026-12-15; falta la verificación en navegador)
- Origen: pedido del dueño con captura del Overview (2026-12-15)
- Secciones afectadas: Métricas (Overview)

## Problema
1. El Overview mostraba siempre los últimos 6 meses desde hoy: no se podía mirar un mes anterior.
2. La tarjeta decía "vs. mes anterior" aunque comparara contra un mes de hace varios, y sin comparación quedaba muda. El Dashboard ya seguía F.4 (D96): contra el mes calendario anterior, con el mes nombrado.

## Decisión
- Alcance: el dueño aprobó en el chat sumar el selector de mes al lanzamiento (2026-12-15).
- Selector de mes en "KPIs principales", con el `PeriodSelect` existente (últimos 12 meses). Va en la URL como `?mes=AAAA-MM` y reemplaza la entrada del historial (es un filtro). Un valor inválido o futuro muestra el mes en curso con el aviso "Ese mes no está disponible. Te mostramos el mes en curso.".
- Cada tarjeta muestra el último dato hasta el mes elegido ("Dato de <mes>" si es anterior).
- Comparación con `compareWithPrevious` (F.4), con el mes nombrado ("10% vs. noviembre"). Sin mes anterior con dato: "Sin un mes anterior para comparar". Con el anterior en 0: "Sin variación: en <mes> el valor fue 0".
- Mirando un mes pasado sin datos no se muestra "Primero carga tus métricas": se ven las tarjetas con su "sin dato".
- El color del delta sigue neutro (regla de cloudvalley-brand). Verde o rojo según si la métrica mejora queda en BL-07, ratificado por el dueño el 2026-12-15.
- Año: el selector cubre 12 meses hacia atrás. Una vista anual no se define aquí.

## Análisis de cambio
1. Sentido común: mirar otro mes es la pregunta natural de un founder; se reutiliza el selector de Explorador.
2. Clics: mirar octubre pasa de imposible (o ir a Explorador, 3 clics) a 2 clics (abrir selector, elegir mes). Comparación: 0 clics.
3. Roles: founder dueño y miembro. El fondo no usa esta pestaña; su ficha ya sigue F.4. Admin y persona invitada: sin efecto.
4. Estética: un select más junto a "Elegir KPIs". Descartado un selector de año aparte: suma una decisión sin un caso definido.
5. Coherencia: alinea el Overview con F.4 (D96) y con el Dashboard. Sin contradicción con la regla de delta neutro.
