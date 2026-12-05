# ADR-0046: El miembro de la startup gestiona los borradores de Reporte que creó

- Fecha: 2026-12-05
- Estado: vigente, con interpretación provisional (decisión del dueño sobre B8-01: "el miembro puede hacer CRUD de su info"). Dos puntos sin confirmar en PA-21 y PA-22.
- Secciones afectadas: Reporting (startup). Indirectamente Asistente.
- Relacionada con: D57, D72, D54 y D87 del registro del workspace; ADR-0027.
- Número: se salta ADR-0045 porque ya está en uso en otra rama del frontend (`ADR-0045-plataforma-separada-de-planes-y-cobros.md`).

## Contexto
D57 dice que los miembros que no son dueños crean y editan borradores de Reportes, y que solo el dueño publica, comparte con un fondo, cambia la privacidad y revoca. D72 agrega un interruptor del equipo (`publish`, apagado por defecto) para que el miembro publique y envíe. D57 no dice nada sobre eliminar. B8-01 (rama `fix/borradores-miembro`) implementó en la interfaz que el miembro crea y edita, pero no ve "Eliminar". El 2026-12-05 el dueño decidió: "el miembro puede hacer CRUD de su info".

## Decisión
Interpretación provisional: un founder miembro (rol `user` sin `is_owner`) puede crear, ver, editar y eliminar los borradores de Reporte que él creó.
- No puede modificar ni eliminar los borradores de otras personas.
- Nunca elimina un Reporte publicado ni uno con un compartido activo. D57 no lo dice de forma literal; la regla sale de que publicar y compartir son del dueño (D57) y de que lo que ve el fondo sale de la versión publicada (D54).
- Publicar y compartir siguen como en D57 y D72: del dueño, o del miembro con el interruptor `publish` encendido.
- La autorización se aplica en el servidor. Ocultar un botón no es autorización.
- El Asistente no tiene más permisos que el usuario: usa el mismo núcleo y las mismas validaciones que los endpoints.

Sin confirmar (ver preguntas abiertas):
- PA-21: si "su info" incluye algo más que los borradores. Recomendación: limitarlo a los borradores de Reporte que creó el miembro.
- PA-22: el detalle de implementación, en análisis.

## Alternativas descartadas
- Dejar eliminar solo al dueño, que es lo que hace hoy la rama de B8-01: contradice la decisión del dueño.
- Que el miembro elimine cualquier borrador de la startup: puede borrar trabajo de otra persona sin que lo sepa.

## Consecuencias
- Amplía D57 con eliminar y la limita a lo propio. No reemplaza D57: la completa.
- Diferencias con lo que existe hoy, sin resolver (detalle en PA-22):
  - Servidor (`update-financial-report`): cualquier miembro de la startup edita el borrador de cualquier Reporte, también el del dueño y el borrador vivo de un Reporte publicado. La nota de D57 en el registro dice lo mismo.
  - Servidor (`delete-financial-report`): ya permite que el miembro elimine su propio borrador (creado por él, nunca publicado, sin compartidos activos) y lo rechaza con `owner_required` en los demás casos.
  - Interfaz (rama `fix/borradores-miembro`): el miembro no ve "Eliminar" y un test lo fija (`ReportDraftsMember.test.tsx`).
- `roles.md` asigna "lo destructivo" al dueño. Eliminar un borrador propio queda como excepción acotada.

## Análisis de cambio
1. Sentido común: quien arma un borrador debe poder descartarlo sin depender del dueño. Lo que ya vio un fondo no se elimina desde una cuenta de miembro.
2. Clics: el miembro elimina su borrador en un paso con confirmación, sin pedírselo al dueño.
3. Roles: founder miembro (gana eliminar lo propio), founder dueño (sin cambios), fondo (sin cambios: nunca ve borradores, D54), admin (sin cambios), Asistente (nunca más que el usuario).
4. Estética: reutiliza la acción "Eliminar reporte" y `ConfirmationDialog` que ya usa el dueño.
5. Coherencia: no contradice el texto de D57 ni D72. Se separa de la nota de D57 y del servidor actual en cuanto a editar borradores ajenos (PA-22).
