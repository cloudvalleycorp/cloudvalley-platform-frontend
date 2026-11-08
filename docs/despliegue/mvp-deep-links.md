# M32: inventario de deep links y URL (Paso 1)

Estado: inventario inicial del 2026-11-06 (las tablas 1 a 4 describen el punto de partida) y estado final en la sección 5. Base: reglas 1 a 11 de "Deep links y URL" en `CLAUDE.md`. Código leído en rama `feat/mvp-manual` (con cambios de M31 sin commitear en el árbol). La columna "Cumple" es una estimación por lectura de código; se confirma al cerrar cada brecha. No hay hook `useUrlState` hoy: cada pantalla usa `useSearchParams` por su cuenta.

Tipo: T = tarea (necesita URL), C = confirmación rápida (sin URL), P = pantalla/pestaña/filtro.

## 1. Pantallas (`src/App.tsx`)

| Elemento | Ruta | Tipo | Cumple | Archivo |
|---|---|---|---|---|
| Inicio | `/` | P | SÍ | pages/Index.tsx |
| Login | `/login` (`?next=`, `?error=invalid_link`) | P | SÍ | pages/Login.tsx |
| Onboarding | `/onboarding` (`?code=`, `?invite=`, `?role=`) | P | PARCIAL: regla 10 (token `invite` en la URL, revisar historial/analítica) | pages/Onboarding.tsx |
| Invitaciones | `/invitations?invitation_id=` | T | PARCIAL: regla 10 | pages/Invitations.tsx |
| Dashboard | `/dashboard` (`?message=`) | P | SÍ; regla 8 NO (fondo en `/dashboard`) | pages/Dashboard.tsx |
| Roadmap | `/roadmap?task=` | P+T | PARCIAL: `task` se lee una vez (`useRef`), no sigue la URL; regla 3/6 | pages/Roadmap.tsx |
| Métricas | `/metrics`, `/metrics/:metricId` | P | SÍ en ruta; ver pestañas | pages/Metrics.tsx |
| Fuentes | `/growth-tracker/sheets` | P | ver paneles | pages/Sources.tsx |
| Reporting (lista) | `/reporting?q=&estado=&nuevo=1` | P | PARCIAL: revisar push/replace (reglas 1, 5) | pages/Reporting.tsx |
| Editor de reporte | `/reporting/:reportId?modo=&periodo=&analitica=1` | P | PARCIAL: `modo` y `analitica` solo se leen al montar (reglas 3, 6); sin `document.title` | pages/ReportEditor.tsx |
| Data Room | `/data-room?doc=` | P | PARCIAL: `doc` leído una vez; carpeta y pestaña Explorar/Accesos sin URL (reglas 1, 2, 6) | pages/DataRoom.tsx |
| Ajustes | `/settings` | P | revisar secciones (regla 2) | pages/Settings.tsx |
| Cuenta | `/account` | P | revisar secciones | pages/Account.tsx |
| Conexiones | `/conexiones` | P | PARCIAL: detalle de conexión sin URL | pages/Connections.tsx |
| Admin inicio | `/admin` | P | regla 8 a verificar (no admin) | pages/Admin.tsx |
| Admin startup | `/admin/startup/:id` | P | SÍ en ruta | pages/AdminStartup.tsx |
| Admin empresas | `/admin/companies` | P | PARCIAL: filtros sin URL (regla 2) | pages/AdminCompanies.tsx |
| Admin usuarios | `/admin/users` | P | PARCIAL: filtros sin URL | pages/AdminUsers.tsx |
| Admin fondos | `/admin/funds`, `/admin/funds/:id` | P | PARCIAL: filtros sin URL | pages/AdminFunds.tsx, AdminFund.tsx |
| Admin datos financieros | `/admin/financial-data` | P | PARCIAL: filtro de empresa sin URL | pages/AdminFinancialData.tsx |
| Admin roadmap | `/admin/roadmap` | P | PARCIAL | pages/AdminRoadmap.tsx |
| Admin conexiones | `/admin/connections` | P | PARCIAL | pages/AdminConnections.tsx |
| Overview fondo | `/overview` | P | PARCIAL: filtros/selección sin URL (a confirmar); regla 8 | pages/InvestorOverview.tsx |
| Portfolio | `/portfolio?mode=compare` | P | PARCIAL: modo en URL; revisar push; regla 8 | pages/InvestorPortfolio.tsx |
| Empresa del fondo | `/companies/:company_id?tab=&report=&doc=` | P | PARCIAL: `report`/`doc` leídos sin sincronizar al cerrar | pages/InvestorCompany.tsx |
| Tareas del fondo | `/tasks` | P | NO: filtros sin URL (reglas 1, 2) | pages/InvestorTasks.tsx |
| Requisitos | `/requisitos?tab=segments` | P | PARCIAL: revisar push | pages/FundMetricRequirements.tsx |
| Redirects heredados | `/analiticas`, `/portfolio/:company_id`, `/admin/organizations` | P | SÍ (`Navigate replace`) | App.tsx |
| No encontrada | `*` | P | SÍ (regla 9); `document.title` a revisar | pages/NotFound.tsx |

Regla 8 (global): no existe pantalla compartida "No tenés acceso a esta sección". NO.

## 2. Pestañas, modos, filtros y submenús

| Elemento | Param actual | Tipo | Cumple | Archivo |
|---|---|---|---|---|
| Métricas: Explorador / Resumen / Fuentes | `?tab=explorer\|overview\|sources` | P | PARCIAL: verificar `aria-selected` y push | pages/Metrics.tsx |
| Explorador: vista anual/mensual, categoría | sin URL | P | NO (reglas 1, 2, 6) | components/metrics/MetricsExplorerTab.tsx |
| Explorador: período | `?period=` | P | SÍ (con aviso por inválido) | MetricsExplorerTab.tsx |
| Explorador: carga de un valor | `?load=`, `?fulfill=` | T | SÍ | MetricsExplorerTab.tsx |
| Metrics: panel de una métrica | `/metrics/:metricId` | T | SÍ | pages/Metrics.tsx |
| Reporting: Todos/Compartidos/Borradores | `?estado=` | P | PARCIAL: validar replace y aviso | pages/Reporting.tsx |
| Reporting: búsqueda | `?q=` | P | PARCIAL: validar replace | pages/Reporting.tsx |
| Editor: Editar/Vista previa, período | `?modo=`, `?periodo=` | P | PARCIAL: no siguen la URL tras montar | pages/ReportEditor.tsx |
| Data Room: carpeta, Explorar/Accesos | sin URL | P | NO | pages/DataRoom.tsx |
| Fuentes: tipo de historial | `?tipo=` | P | PARCIAL: validar | pages/Sources.tsx |
| Empresa del fondo: pestañas | `?tab=` | P | PARCIAL: `aria-selected`/push | pages/InvestorCompany.tsx |
| Requisitos: Métricas / Segmentos | `?tab=segments` | P | PARCIAL | pages/FundMetricRequirements.tsx |
| Portfolio: lista / comparar | `?mode=compare` | P | PARCIAL | pages/InvestorPortfolio.tsx |
| Sidebar (submenús Comparar, Segmentos) | deriva de `mode`/`tab` | P | PARCIAL: `aria-current` a verificar | components/AppSidebar.tsx |
| Filtros admin (empresas, usuarios, fondos, conexiones, datos) | sin URL | P | NO | pages/Admin*.tsx |
| Filtros de `/tasks` | sin URL | P | NO | pages/InvestorTasks.tsx |
| Overview: filtros | sin URL (a confirmar) | P | NO | pages/InvestorOverview.tsx |

## 3. Diálogos, hojas y paneles

| Elemento | URL actual | Tipo | Cumple | Archivo |
|---|---|---|---|---|
| Compartir reporte | sin URL (verificar `ShareDialog` del Data Room y el de reportes) | T | NO (regla 3) | components/dataRoom/ShareDialog.tsx |
| Analítica de reporte | `?analitica=1` (solo al montar) | T | PARCIAL (6) | components/metrics/ReportAnalyticsSheet.tsx |
| Analítica de documento | sin URL | T | NO | components/dataRoom/DocumentAnalyticsSheet.tsx |
| Analítica de carpeta | sin URL | T | NO | components/dataRoom/FolderAnalyticsSheet.tsx |
| Detalle de documento / carpeta | `?doc=` solo lectura inicial | T | PARCIAL | pages/DataRoom.tsx |
| Mover a carpeta | sin URL | C | SÍ | components/dataRoom/FolderPickerDialog.tsx |
| Historial de cargas de un valor | sin URL | T | NO | components/metrics/RecordHistoryDialog.tsx |
| Info de una métrica | sin URL | T | NO (cubierto por `/metrics/:id`; confirmar) | components/metrics/MetricInfoSheet.tsx |
| Editor de una métrica | sin URL | T | NO | components/metrics/MetricPropertyPanel.tsx |
| Elegir KPI | sin URL | C | SÍ | components/metrics/KpiPickerDialog.tsx |
| Fuentes de datos de una métrica | sin URL | P | a revisar | components/metrics/MetricsDataSourcesTab.tsx |
| Revisión de planilla | `?revisar=` | T | SÍ | components/sources/ReviewSheet.tsx |
| Programar actualización | `?programar=` | T | SÍ | pages/Sources.tsx |
| Deshacer carga | `?deshacer=` | T | SÍ | components/ingest/UndoImportDialog.tsx |
| Detalle de planilla | `?planilla=`, `?connection_id=` | T | SÍ | pages/Sources.tsx |
| Selector de Google Sheets | sin URL | C | SÍ | components/sources/GooglePickerDialog.tsx |
| Selector de métrica (ingest) | sin URL | C | SÍ | components/ingest/MetricPicker.tsx |
| Detalle de tarea del roadmap | `?task=` solo lectura inicial | T | PARCIAL | components/roadmap/RoadmapTaskDetailSheet.tsx |
| Detalle de conexión (admin/usuario) | sin URL | T | NO | pages/Connections.tsx, AdminConnections.tsx |
| Miembros (celda admin) | sin URL | C | SÍ | components/admin/MembersCell.tsx |
| Búsqueda global (fondo) | sin URL | C | SÍ | components/investor/GlobalSearch.tsx |
| Confirmaciones y formularios genéricos | sin URL | C | SÍ | components/ConfirmationDialog.tsx, FormDialog.tsx |
| Recorte de imagen | sin URL | C | SÍ | components/ImageCropDialog.tsx |
| Zona horaria (combobox) | sin URL | C | SÍ | components/settings/TimezoneCombobox.tsx |
| Query builder pickers | sin URL | C | SÍ | components/metrics/query-builder/* |

## 4. Navegación absoluta o recarga completa (regla 9 "rutas relativas")

- `window.location.assign("/login")` en ~25 sitios (`AuthContext`, `membership`, `recordHistory`, `dashboardKpis`, `companySettings`, `Invitations`, `Onboarding`, `MyOrganization`, `NoMembershipScreen`, `ProfileSection`, `OrganizationSection`, `InvestorCompany`): rutas relativas, pero sin `?next=` en varios (regla 7). Recarga completa intencional tras logout; a unificar con `loginUrlWithNext`.
- `loginUrlWithNext` ya usado en `PlatformAgentPanel`, `usePlatformAgent`, `aiInsights`, `financialData`. Residuo conocido: renombrar/eliminar conversación del Asistente (`handleMembershipError`).
- `window.location.href = data.auth_url` (OAuth externo) en `IntegrationsSection.tsx` y `useSources.ts`: permitido (redirección a proveedor), sin host propio escrito.
- `Onboarding.tsx:91` `window.location.href = "/login"`: relativo, cambiar a `navigate`.
- Ninguna dirección `http` escrita a mano ni `<a href="/…">` interno encontrado por grep.
- `document.title`## 5. Estado final (M32, rama feat/mvp-manual)

Verificación: tsc OK; vitest 97 archivos, 843 tests, 0 fallos; eslint 0 errores (31 advertencias previas); build OK. Navegador: NOT TESTED (sin MCP de navegador).

| Elemento | Estado | Param / mecanismo | Commit |
|---|---|---|---|
| Destino tras login (regla 7) | SÍ | `?next=` validado (`safeInternalPath`); Login lo recuerda en sessionStorage y Index lo consume; `LoginRedirect` en todas las guardas sin sesión; `redirectToLogin()` en todo 401 | bde4033, 1454725 |
| Sin permiso (regla 8) | SÍ | `WrongRoleScreen`/`WrongRoleContent` (areas fund, startup, admin) en Admin*, Dashboard, Metrics, Roadmap, Sources, Reporting, ReportEditor, DataRoom, Portfolio, Empresa, Requisitos; AppLayout explica en lugar de redirigir a un fondo en pantallas de startup | 665e358 |
| Hook de URL | SÍ | `useUrlState` (push/replace, inválido, aviso), `useUrlPatch`, `useUrlPanel` | 5346eac, 66ec058 |
| Explorador: vista, categoría, mes, año | SÍ | `?vista=anual\|mensual`, `?categoria=`, `?mes=YYYY-MM`, `?anio=YYYY`; vista y categoría push, mes y año replace; `?load=`/`?period=` conservados | c32167a |
| Explorador: modo Cargar/Todas las métricas | PARCIAL | sigue en estado local (`pageMode`) | |
| Data Room: pestaña y carpeta | SÍ | `?tab=explorar\|accesos`, `?carpeta=<id>\|sin-categorizar`; carpeta inexistente avisa y vuelve a la raíz; `?doc=` conservado | 25dd04d |
| Compartir y Actividad de documento/carpeta | PARCIAL | `?panel=compartir-documento-<id>`, `actividad-documento-<id>`, `compartir-carpeta-<id>`, `actividad-carpeta-<id>`; solo abre si la fila está en la carpeta visible | 66ec058 |
| Historial de un valor | SÍ | `?historial=<recordId>` (inexistente: aviso y limpia) | 6f6449b |
| Analítica de un reporte | SÍ | `?analitica=1` (M31) | |
| Detalle de tarea del Roadmap | SÍ | `?task=<startup_task_id>` push al abrir, replace al cerrar, aviso si no existe | dd0abb6 |
| Filtros de admin | SÍ | `?estado=` (empresas, fondos, conexiones), `?q=` y `?rol=` (usuarios), `?pilar=` (roadmap), `?periodo=` y `?empresa=` (datos financieros), todos replace | 974364d |
| `/tasks`, búsqueda del Portfolio, segmento del fondo | SÍ | `?filtro=mine\|overdue\|upcoming\|done` (push), `?q=` (replace), `?segmento=<id>` (replace, hook compartido) | 974364d |
| Pestañas de la empresa del fondo | SÍ | `?tab=` ahora push, `aria-current`, aviso si es inválida | f91ad13 |
| Reporting: filtros | SÍ | `?q=`, `?estado=` (replace, ya existían) y aviso si el estado es inválido | f91ad13 |
| Tokens de invitación (regla 10) | PARCIAL | fuera de la analítica de Vercel (`beforeSend`) y de `?next=`; siguen en la URL y el historial de `/onboarding?invite=` y `?code=` (quitarlos rompe recargar) | ca1030c |
| Rutas relativas | SÍ | guardia `navigationGuard.test.ts`; los `window.location.assign("/...")` son relativos; `auth_url` de OAuth es externo | eb2b9f6 |
| `document.title` | SÍ | `RouteTitle` + `routeTitle.ts` (el título del editor de reporte es genérico "Reporte") | eb2b9f6 |
| Compartir un reporte (ReportEditor) | NO | panel de accesos sin URL | |
| Editor de una métrica | PARCIAL | `/metrics/:id` identifica la métrica; el panel de edición no tiene param | |
| Detalle de una conexión | NO | sin URL | |
| Rango y modo de comparación del Portfolio | NO | siguen en estado local | |
| Regla 10: foco al cerrar | NOT TESTED | Radix restaura el foco; no se vio en navegador | |
