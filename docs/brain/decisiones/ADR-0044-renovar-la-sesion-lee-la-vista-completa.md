# ADR-0044: Renovar la sesión no borra lo que ya se sabía

- Fecha: 2026-12-04
- Estado: vigente (corrección de un defecto reportado por el dueño)
- Secciones afectadas: Acceso y onboarding (fundador sin startup), Portfolio del fondo, perfil
- Relacionada con: ADR-0040, ADR-0042

## Contexto
`refresh-session` renueva la cookie y devuelve una vista corta: identidad y organización. El frontend la aplicaba como si fuera completa y borraba lo que no venía. Efectos: una cuenta nueva sin startup perdía "Crear mi startup" después de completar su nombre, hasta recargar; el Portfolio del fondo podía quedar vacío (agravado por ADR-0042); y se borraban la foto, el cargo y el LinkedIn en memoria.

## Decisión
Después de renovar la cookie, el frontend vuelve a leer la sesión completa. Si esa lectura falla, aplica la vista corta sin borrar los campos que no trae; si la vista corta ya trae organización, deja de ofrecer crear una.

## Alternativas descartadas
- Que `refresh-session` devuelva la vista completa: duplica la lógica de `get-session` en otra función y exige desplegar el servidor.
- Recargar la página después de cada renovación: se pierde el estado de la pantalla.

## Consecuencias
Cada renovación hace una lectura adicional. Una sola fuente define la vista completa de la sesión.

## Análisis de cambio
1. Sentido común: renovar no puede quitar permisos. 2. Clics: desaparece la recarga manual. 3. Roles: fundador sin startup, fondo y cualquier persona que edite su perfil. 4. Estética: sin cambios. 5. Coherencia: respeta ADR-0040 y ADR-0042.
