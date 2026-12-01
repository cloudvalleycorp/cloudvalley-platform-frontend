# ADR-0038: El dueño puede revocar a quien eliminó su cuenta

- Fecha: 2026-11-30
- Estado: vigente. Servidor y pantalla construidos el 2026-11-30; probado en local, sin desplegar
- Secciones afectadas: Configuración (equipo), Acceso (restaurar), Admin
- Completa: ADR-0018, ADR-0029 y D131

## Contexto
Un miembro que eliminaba su cuenta desaparecía del equipo, el dueño ya no podía expulsarlo y, dentro de los 30 días, restauraba la cuenta y recuperaba el acceso a la organización.

## Decisión
Durante los 30 días, esa persona sigue apareciendo en el equipo como cuenta eliminada, y el dueño (o el admin) puede revocarla. Si se la revoca, igual puede restaurar su cuenta, pero sin la organización. Si no, vuelve como hoy.

## Alternativas descartadas
Impedir restaurar la cuenta (castiga a la persona por algo que es suyo); expulsarla siempre al eliminar su cuenta (quien se arrepiente pierde el equipo sin motivo).

## Consecuencias
Revocar no borra contenido de la organización (D123) ni cambia el plazo de borrado. La pantalla de restaurar debe decir que vuelve sin la organización cuando fue revocada.

## Análisis de cambio
1. Sentido común: quien decide quién entra a la organización es su dueño. 2. Clics: revocar es una acción en la fila de la persona, con confirmación. 3. Roles: dueño y admin revocan; el miembro no; la persona afectada recupera su cuenta sin organización. 4. Estética: la fila del equipo con estado "Cuenta eliminada" y su fecha límite. 5. Coherencia: D123, D131 y ADR-0029.
