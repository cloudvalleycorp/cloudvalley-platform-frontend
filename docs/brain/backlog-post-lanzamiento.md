# Backlog posterior al lanzamiento

Nada de esto se hace sin aprobación explícita del dueño. Ver `docs/brain/scope-lanzamiento.md`.

## Fuera de alcance

| ID | Sección | Qué es | Motivo |
|---|---|---|---|
| BL-01 | Dashboard | Lista de pasos de configuración con progreso para cuentas nuevas (regla 6 de la voz). El estado vacío sí entra | Componente y flujo nuevos |
| BL-02 | Dashboard | Recordatorio al fondo desde "Sin abrir" | Función nueva y backend |
| BL-03 | General | Regresión visual (Prompt 4b) | Excluida de forma expresa |
| BL-04 | Métricas | Paleta de gráficos. Los tokens `--chart-1` a `--chart-4` ya agregados no se usan salvo que Métricas no se pueda migrar sin ellos | Excluida, con esa condición |
| BL-05 | Admin | Dividir `/admin/plans` en varias pantallas | Rediseño de la arquitectura de información |
| BL-06 | General | Dividir el bloque principal de la aplicación para que cargue más rápido | Mejora, no es rebranding |
| BL-07 | Diseño | Color del delta según si la métrica mejora o empeora (verde o rojo semántico). Necesita saber, por métrica, si subir es bueno | Función nueva y datos de cada métrica |
| BL-08 | Dashboard | Tarjeta de Readiness score con barras de avance y pill de cohorte, como en `design/reference-dashboard.png` | Bloques y datos que el Dashboard no muestra hoy |
| BL-09 | Data Room | Aviso en Explorar si no se puede saber qué carpetas están compartidas: ante un fallo el ícono no aparece (el error solo se ve en Accesos) | No es P0 ni P1 (ADR-0025) |
| BL-10 | Operación | Sincronizar contactos con Resend de forma automática, con bajas en los dos lados y borrado de cuentas eliminadas (ADR-0034) | Función nueva, envía datos personales a un servicio externo |
| BL-11 | Admin | (APROBADO y construido: ADR-0036) Botón para exportar contactos | Queda para después: pantalla de historial de exportaciones |
| BL-12 | Operación | Automatizar scripts/retencion.py (hoy manual, pide frase de confirmación; en el lanzamiento se corre cada semana a mano) y borrar el registro de exportaciones de contactos a los 24 meses (no construido) | El primer vencimiento del registro llega en dos años |

## Pendiente de tu decisión (no los trato como descartados)

El alcance escrito no los incluye, pero son defectos o riesgos de lo que ya existe.

| ID | Sección | Qué es | Gravedad |
|---|---|---|---|
| PD-01 | Accesos | Seis problemas de seguridad P1 hallados por lectura: expulsión evitable al eliminar la cuenta, sesiones y enlaces viejos, cambio de correo, carpetas del data room que cambian lo que ve el fondo y limpieza que no se reintenta | P1 |
| PD-02 | Accesos | La pantalla de aceptación puede entrar en bucle: el servidor ya está corregido sin guardar; falta la protección en el frontend | P0 |
| PD-03 | Calidad | 75 pruebas del frontend fallaban antes del sistema de diseño | P1 |
| PD-04 | Accesos | Decisiones 1 a 11 de las revisiones de acceso y eliminación. Varias piden backend o funciones nuevas | P1 y P2 |
| PD-05 | Accesibilidad | Campos sin etiqueta visible. La accesibilidad del alcance nombra contraste, foco y área táctil | P2 |

## PRIORIDAD 1 después del lanzamiento

| ID | Sección | Qué es | Riesgo mientras tanto |
|---|---|---|---|
| BL-P1 | Fondo: Resumen y Portfolio | Con el filtro por batch, el promedio de Comparar y los totales del Resumen parecen calcularse sin el filtro; tareas y actividad tampoco (PA-11, lectura de código, sin reproducir). Decisión del dueño del 2026-11-30: queda para después | El fondo puede leer el promedio de toda la cartera creyendo que es el del batch |

## Anotado al cerrar las fallas de acceso
| ID | Sección | Qué es |
|---|---|---|
| BL-13 | Acceso | La baja hecha por el admin no sube session_version: si reactiva antes de que venza la cookie, esa sesión puede revivir |
| BL-14 | Acceso y secciones de la startup | Cuenta sin organización: en lugar de una pantalla casi vacía, mostrar cada sección (Dashboard, Roadmap, Métricas, Data Room, Reportes) con datos de ejemplo claramente rotulados, para que se entienda qué hará la plataforma antes de unirse o crear la startup. Condiciones: rótulo visible "Ejemplo" en cada pantalla, sin acciones que escriban ni se confundan con datos reales, datos sintéticos fijos del producto y no de ninguna organización, y que la pantalla "Aún no tienes una startup" siga indicando cómo unirse o crear. Requiere decisión de producto: la regla del proyecto prohíbe sustituir en silencio datos reales por inventados | Función nueva; propuesta del dueño 2026-12-01 |
| BL-15 | Data Room | Guía de documentos: "Ya lo tengo" para vincular un documento subido antes con otro nombre a su ítem del catálogo, y "No aplica" para sacar un ítem que no corresponde a la startup (ADR-0092) | Función nueva; la guía de lanzamiento solo aclara que no hace falta volver a subirlo |

| BL-16 | Memoria (reingreso) | Panel que envía el enlace de reingreso él mismo, sin pasar por la pantalla de Login (P2-2 de la ronda 8) | Recortado el 2026-12-23: mecanismo nuevo, la cuarta ronda de reingreso solo corrige textos y simplifica |
| BL-17 | Memoria (reingreso) | Enlace de "cerrar sesión" en la pantalla de reingreso, para quien está en la cuenta equivocada | Recortado el 2026-12-23: pantalla y acción nuevas |
| BL-18 | Memoria (reingreso) | Reingreso por código de 6 dígitos para quien abre el correo en el celular | Recortado el 2026-12-23: mecanismo y contrato nuevos en el servidor |
| BL-19 | Memoria (reingreso) | Avisar cuando el enlace se abrió en un dispositivo o navegador distinto del que lo pidió | Recortado el 2026-12-23: la marca es del navegador, no de la persona; requiere diseño |
| BL-20 | Memoria (reingreso) | Consultar `sesion_reciente` al abrir Deshacer todo o el formulario, para mostrar el panel antes de actuar (ahorra 2 clics y la pestaña nueva) | Recortado el 2026-12-23: lectura nueva en cada apertura |
| BL-21 | Memoria (reingreso) | Eventos de analítica del reingreso (`reauth_link_sent`, `reauth_invalid_link_shown`) | Recortado el 2026-12-23: necesita decisión del dueño sobre qué se mide |
| BL-22 | Memoria (reingreso) | Diferenciar el 429 de 60 s del de 1 hora en el reingreso, con texto propio para cada uno | Recortado el 2026-12-23: requiere que el servidor distinga los dos límites |
| BL-23 | Memoria (reingreso) | Guardar `{t, next, email}` en la marca `cv_reauth_sent_at` en vez de solo la hora | Recortado el 2026-12-23: cambio de formato de la marca |
| BL-24 | Memoria (reingreso) | Un `reauth=1` escrito a mano por un admin lleva a una ruta sin permiso: verificar en navegador y decidir el destino | Recortado el 2026-12-23: sin reproducir en navegador |
| BL-23 (nota) | Memoria (reingreso) | Borde de dos pestañas: la marca `cv_reauth_sent_at` se consume en la pestaña que la lee primero; con dos pestañas de Login abiertas, la otra puede redirigir a "/" | Anotado el 2026-12-23: es parte del cambio de formato de la marca de BL-23, sin reproducir |
| BL-25 | Memoria (Conexiones de IA) | Los textos `ai_connect_address_error`, `ai_connect_no_clients` y `ai_connect_org_disabled` llevan `team@cloudvalley.vc` en texto plano: darles un enlace `mailto:` como en el Login | Anotado el 2026-12-23: texto con enlace dentro de un catálogo de cadenas simples; P3 |
| BL-26 | Memoria (detalle) | Doble diálogo al confirmar Deshacer: el detalle queda abierto debajo de la confirmación | Anotado el 2026-12-23: se queda así por el reingreso, que vuelve al detalle; P3 |
| BL-27 | Memoria (introducción del fondo) | La introducción del fondo dice "reglas, decisiones y términos", pero el fondo solo tiene Tesis y Criterio de seguimiento | Anotado el 2026-12-23: copy; P3 |
| BL-28 | Memoria (estado vacío) | El estado vacío es una oración larga y centrada frente a listas alineadas a la izquierda: alinearlo | Anotado el 2026-12-23: patrón del catálogo (`EmptyState`); P3 |
| BL-29 | Login (reingreso) | "Volver" arriba del formulario: moverlo al pie | Anotado el 2026-12-23: cambio de orden de una pantalla compartida; P3 |
| BL-30 | Memoria (Conexiones de IA) | "Ir a Conexiones de IA" con 4 px de desfase respecto de la línea de texto | Anotado el 2026-12-23: ajuste de alineación de `ActionLink` en una fila; P3 |
| BL-31 | Memoria (detalle) | Regresión de foco: abrir el detalle, pulsar Editar, cancelar o Escape y cerrar el detalle deja el foco en `<body>`; debe volver a la fila de origen (WCAG 2.4.3) | Anotado el 2026-12-23 por la medición de la ronda 13: el destino de foco desapareció al evitar el paso por la fila; arreglo: enfocar la fila de origen de forma explícita (marca `data-*`) en `onCloseAutoFocus` cuando el cierre no va a Editar; P2 |
| BL-32 | Diálogos (catálogo) | La X de cierre de `ui/dialog.tsx` usa trazo 2 y `h-4 w-4`: debe usar `--icon-stroke` e `--icon-sm` (P-10) | Anotado el 2026-12-23: componente compartido por todos los diálogos y roles; exige medir todos; P2 |
| BL-33 | Bloques con enlace | El ícono `Link2` de `AnchorBlock.tsx` mide 14 px con trazo 2: debe usar `--icon-sm` e `--icon-stroke` (P-11) | Anotado el 2026-12-23: componente compartido; P2 |
| BL-34 | Asistente | El panel del Asistente (z 70) se pinta sobre los diálogos (z 50) y tapa su X (P-02) | Anotado el 2026-12-23: capas de la app entera; P2 |
| BL-35 | Login y pantallas legales | El enlace "Contacto" de `LegalParts.tsx` mide 24 px de área táctil: agregar `hit-target` y separación | Anotado el 2026-12-23 por la pasada final de diseño: componente compartido por todas las pantallas de acceso; P2 |
| BL-36 | Memoria (reingreso) | "Confirmar que soy yo" es un botón `sm` de 32 px visuales; tiene área táctil de 44 px por `hit-target`, falta decidir si debe verse más alto | Anotado el 2026-12-23: visual del catálogo; P3 |
| BL-37 | Memoria (Editar) | El anillo de foco del título enfocable va pegado a la primera letra; compensar con relleno interno y margen negativo del mismo valor (`--space-1`) | Anotado el 2026-12-23: estético; P3 |
| BL-38 | Admin | Los campos de solo lectura de `AdminSignupLinks.tsx` (enlace creado) y `AdminUsers.tsx` (correo bloqueado) cambiaron de aspecto con `--surface-readonly`; medir en navegador que el enlace creado siga leyéndose como algo que se copia | Anotado el 2026-12-23: sin medir; P3 |
| BL-39 | Memoria (Editar) | Escape en Editar descarta los cambios escritos sin avisar: evaluar contra `docs/flows/memoria.md` | Anotado el 2026-12-23: sin evaluar; P3 |
| BL-40 | Catálogo | Dos diferencias antiguas entre `src/styles/tokens.css` y la copia del skill: el `@font-face "Inter Placeholder"` y el selector oscuro `.dark` | Anotado el 2026-12-23: no tocadas por esta tanda; P3 |
| BL-41 | Catálogo (FormDialog) | Ninguna prueba unitaria de `FormDialog` ejercita `onCloseAutoFocus` en sus dos ramas (solo la cubre Memoria) | Anotado el 2026-12-23: prueba faltante; P3 |
| BL-42 | Reporting (compartir) | Un miembro con permiso de publicar no ve con qué fondos ya se compartió un reporte: `reporting/list-financial-report-shares` exige `is_owner` (o admin) | Anotado el 2026-12-31: defecto; P2 |
