# Tu plan

## Alcance de lanzamiento

- Migración visual de las pantallas que ya existen: tokens, tipografía, botones y componentes base. El lint la cuenta junto con Cuenta (208 líneas en total).
- Accesibilidad: contraste AA, foco visible y área táctil.
- Estados vacíos y de error de esas pantallas.
- Contradicción: el Asistente figura como incluido y se invita a usarlo, pero existe el mensaje "La IA no está disponible en tu cuenta" (`src/lib/aiCredits.ts:23`). Si no está disponible, no se lista como incluido ni se sugiere.
- Un solo "Escríbenos" por pantalla.
- Lo incluido se cuenta una sola vez (hoy, según el dueño, tres lugares más "Comparar planes").
- Subtítulo "Qué incluye el plan de tu startup y hasta cuándo" (`src/pages/Plan.tsx:232`): quitar "y hasta cuándo" cuando no hay fecha.

Los puntos de contenido vienen de los ejemplos que dio el dueño. El auditor se detuvo antes de confirmarlos: los textos citados existen en el código, pero no se reprodujeron en pantalla.

## Especificación
Pendiente. La auditoría de esta sección se detuvo antes de escribir hallazgos. Sin especificación aprobada no se implementa.
