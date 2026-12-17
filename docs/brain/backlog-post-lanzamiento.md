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

