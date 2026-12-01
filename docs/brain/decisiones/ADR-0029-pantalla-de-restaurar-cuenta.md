# ADR-0029: Pantalla de restaurar cuenta

- Fecha: 2026-11-30
- Estado: vigente (pedida por el dueño; desarrolla D131 y ADR-0018)
- Secciones afectadas: Acceso, Configuración

## Contexto
Una persona que eliminó su cuenta y vuelve a ingresar no debe entrar de una vez ni quedar sin saber qué pasó.

## Decisión
Con la cuenta eliminada y dentro del plazo, la persona ve una pantalla que dice cuándo pidió eliminarla y hasta cuándo puede restaurarla, y elige Restaurar mi cuenta o Salir sin restaurar. Aclara que vuelve a su perfil, que Google hay que reconectarlo y, si el servidor lo informa, que las conexiones con fondos siguen desconectadas. Con el plazo vencido lo dice y ofrece escribir al equipo. Un solo botón principal. No existe otra entrada a la plataforma mientras esta pantalla se muestra.

## Alternativas descartadas
Entrar directo y avisar después; una pantalla solo con la fecha de borrado.

## Consecuencias
El servidor expone en la sesión restringida la fecha de eliminación y la de borrado definitivo. La limpieza automática a los 30 días sigue necesitando un trabajo programado, que requiere autorización.

## Análisis de cambio
1. Sentido común: la persona decide con la información completa. 2. Clics: restaurar es 1 clic desde que ingresa. 3. Roles: founder y fondo (todo rol con cuenta propia); el admin no elimina su cuenta de esta forma. 4. Estética: pantalla del marco de acceso con componentes del catálogo; se descartó un modal. 5. Coherencia: ADR-0018, ADR-0027 y D131.
