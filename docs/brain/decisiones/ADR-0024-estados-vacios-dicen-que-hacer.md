# ADR-0024: Toda pantalla vacía dice qué hacer

- Fecha: 2026-11-29
- Estado: vigente (pedida por el dueño)
- Secciones afectadas: todas, todos los roles

## Contexto
Había pantallas y tarjetas sin datos que no decían qué hacer.

## Decisión
Cada estado vacío dice qué verás, por qué importa y ofrece un botón (verbo + objeto) hacia algo que ya existe. Si el rol o el plan no permite la acción, no hay botón: se dice quién puede o qué pasará. No se sugieren funciones no disponibles. Vacío, carga, error y sin resultados por filtro son estados distintos.

## Alternativas descartadas
Lista de pasos con progreso en cuentas nuevas (BL-01); texto genérico "Sin datos".

## Consecuencias
Configuración, Tu plan y Asistente también deben cumplirla. design-reviewer la exige.

## Análisis de cambio
1. Sentido común: una pantalla vacía sin salida deja a la persona sin saber seguir.
2. Clics: de buscar dónde hacerlo a 1 clic desde la pantalla vacía.
3. Roles: el texto y el botón cambian según quién puede actuar.
4. Estética: usa el estado vacío existente; se descartaron ilustraciones.
5. Coherencia: aplica la regla 6 de la voz salvo los pasos con progreso (ver PA-03) y ADR-0011.
