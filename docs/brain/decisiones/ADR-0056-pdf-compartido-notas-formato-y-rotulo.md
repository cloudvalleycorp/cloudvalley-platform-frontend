# ADR-0056: PDF compartido: notas visibles, formato de la startup y rótulo de datos vivos

- Fecha: 2026-12-05
- Estado: vigente (decisión del dueño: "termina eso", sobre las tres recomendaciones y el cierre del PDF)
- Secciones afectadas: Reporting, vista del fondo, PDF

## Decisión
- Las notas de sección que salen en el PDF del fondo también se ven en su pantalla.
- El PDF respeta el formato numérico de la startup.
- Con "Datos actualizados" el PDF dice "Datos actualizados al <fecha>", no un número de versión.
- La startup no puede exportar mientras haya métricas calculándose.
- Cuando todo esté verificado se hacen commits locales; sin push ni despliegue.

## Análisis de cambio
1. Sentido común: el PDF no debe decir ni mostrar algo distinto a la pantalla. 2. Clics: sin cambio. 3. Roles: fondo ve las notas; startup espera el cálculo antes de exportar. 4. Estética: sin componentes nuevos. 5. Coherencia: respeta la versión fija de ADR-0047.
