# Roles

Deducido del código el 2026-11-29 (`shared/auth_helpers.py` con `VALID_ROLES = admin, user, investor`; `shared/member_permissions.py`; `shared/dataroom_authorization.py`; `shared/growth_tracker_authorization.py`; guardas de rol en `src/pages/`). Lectura de código, sin prueba en navegador de cada permiso.

## Roles que existen
| Rol | En código | Qué ve y hace | Qué le importa |
|---|---|---|---|
| Founder dueño | `user` con `is_owner` | Toda la startup. Gestiona miembros e interruptores del equipo, plan, y lo destructivo. Ve Integraciones (Conexiones de IA) y decide quién del equipo puede conectar una IA. Publica y comparte reportes. Administra recursos del Data Room | Cumplir con su fondo con poco esfuerzo y controlar qué se comparte |
| Founder miembro | `user` sin `is_owner` | Ve la startup. Ve Integraciones (Conexiones de IA) y conecta su IA si el equipo lo permite. Carga valores y arma borradores. Corrige valores solo con el interruptor `edit_values`; publica y comparte solo con `publish` (ambos apagados por defecto). No administra recursos del Data Room | Cargar datos sin romper nada y saber qué puede hacer |
| Fondo (investor) | `investor` con `fund_id` | Resumen, portfolio, ficha de cada startup conectada, Updates y Data Room compartidos, tareas, requisitos, Conexiones, Configuración (Integraciones con Conexiones de IA, para dueño y miembro) y Tu plan. Solo lee lo publicado y compartido con conexión viva | Datos comparables y al día de sus startups |
| Admin de CloudValley | `admin` | Pantallas `/admin/*`: startups, usuarios, fondos, planes, datos, roadmap y conexiones. No ve Integraciones | Dar de alta, asignar planes y destrabar casos |
| Invitado sin cuenta | sin sesión | Enlaces de invitación y registro (`/invitacion-fondo`, `/r`, `/invitations`) | Entender quién lo invita y qué acepta |

Aceleradora no es un rol del código (ver PA-01). La diferencia entre dueño y miembro de un fondo no quedó deducida en esta lectura (ver PA-07); D126 dice que los miembros gestionan requisitos, segmentos y tareas.

## Superficies compartidas (uno crea, otro ve)
| Qué | Lo crea | Lo ve | Regla |
|---|---|---|---|
| Reporte / Update | Startup | Fondo conectado | Solo la versión publicada y compartida; nunca el borrador |
| Métricas y KPIs | Startup | Fondo, dentro de lo compartido | Con envío fijo el fondo ve la foto enviada |
| Requisitos de métricas y tareas del fondo | Fondo | Startup | D126 |
| Data Room | Startup | Fondo, solo lo compartido | Depende de la conexión viva |
| Conexión e invitaciones | Fondo, startup o admin | Ambos | Al desconectar se desactiva lo compartido |
| Perfil de la startup y perfil del fondo | Cada organización | La otra parte conectada | Lista blanca de campos |
| Plan, pagador y vigencia | Admin | Startup y fondo, cada uno lo suyo | Sin filtrar datos de facturación entre partes |

## Matriz sección por rol
| Sección | Dueño | Miembro | Fondo | Admin |
|---|---|---|---|---|
| Dashboard | Ve y actúa | Ve y actúa | Tiene su propio resumen (`/overview`) | `/admin` |
| Roadmap | Ve y edita | Por verificar (PA-08) | Tareas propias (`/tasks`) | `/admin/roadmap` |
| Métricas y Fuentes | Todo | Carga; corrige con interruptor | Ve lo compartido en la ficha de la startup | `/admin/financial-data` |
| Reporting | Crea, publica, comparte | Borradores; publica con interruptor | Ve Updates compartidos | Acceso por servidor |
| Data Room | Administra y comparte | Accede, no administra | Ve lo compartido | Acceso por servidor |
| Conexiones | Gestiona | Por verificar (PA-08) | Gestiona las suyas | `/admin/connections` |
| Asistente | Consulta y escribe | Consulta; el contexto de métricas y reportes no le da escritura | Solo lectura de lo compartido | Todo |
| Tu plan | Ve y puede pedir Premium | Ve | Ve el suyo | `/admin/plans` |
| Configuración | Cuenta y startup completa | Cuenta y vista de la startup | Cuenta y organización | Cuenta |
