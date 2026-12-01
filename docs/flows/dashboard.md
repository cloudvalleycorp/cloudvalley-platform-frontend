# Dashboard, barra lateral y encabezado

## Alcance de lanzamiento

- Migración visual de las pantallas que ya existen: tokens, tipografía, botones y componentes base. Línea base del lint de estilos: 41 líneas.
- Accesibilidad: contraste AA, foco visible y área táctil.
- Estados vacíos y de error de esas pantallas.
- Orden de bloques: primero cómo está la startup y qué hacer ahora; el saludo y la fecha dejan de ocupar el lugar principal.
- Estado vacío de KPIs: qué se verá, por qué importa y un botón hacia una pantalla que ya existe (sin lista de pasos).
- "Sin abrir" (`src/components/dashboard/ReportViewsSection.tsx:62`): sumar solo una acción que ya exista; hoy hay un enlace al reporte en su nombre.
- "Siempre al día": reemplazar por un texto claro (`src/lib/financialReports.ts:40`; cambia la etiqueta, no los valores de la API).

Los puntos de contenido vienen de los ejemplos que dio el dueño. El auditor se detuvo antes de confirmarlos: los textos citados existen en el código, pero no se reprodujeron en pantalla.

## Especificación
Pendiente. La auditoría de esta sección se detuvo antes de escribir hallazgos. Sin especificación aprobada no se implementa.
