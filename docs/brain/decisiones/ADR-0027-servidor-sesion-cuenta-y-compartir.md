# ADR-0027: Reglas del servidor: sesión atada a la cuenta, compartir solo con conexión y Google al eliminar

- Fecha: 2026-11-30
- Estado: vigente
- Secciones afectadas: Acceso, Configuración, Data Room, Conexiones

## Contexto
Durante el cierre del servidor aparecieron tres reglas que no estaban escritas en ningún lugar.

## Decisión
1) Una sesión solo vale si coincide con la cuenta: misma versión de sesión y mismo correo. Cambiar el correo cierra las sesiones anteriores (SEC-004) y hay que ingresar de nuevo. 2) Una carpeta o documento solo se comparte con una conexión activa de la propia startup; sin conexión no se guarda el compartido. Mover carpetas dentro o fuera de un árbol compartido lo decide el dueño o el admin (SEC-005, D57). 3) Al eliminar la cuenta, la credencial de Google queda en blanco y no se borra el campo, porque otros módulos la leen y la tratan como acceso perdido. Restaurar la cuenta no devuelve Google: hay que reconectarlo.

## Alternativas descartadas
Borrar el campo de la credencial (rompía la lectura directa); permitir compartir sin conexión.

## Consecuencias
Las pruebas del servidor se alinearon con estas reglas. Nada desplegado.

## Análisis de cambio
1. Sentido común: sin esto una sesión vieja sigue valiendo tras cambiar el correo. 2. Clics: sin cambios. 3. Roles: todos los roles con sesión; el fondo ve solo lo compartido con su conexión. 4. Estética: no aplica. 5. Coherencia: D57, D131 y ADR-0022.
