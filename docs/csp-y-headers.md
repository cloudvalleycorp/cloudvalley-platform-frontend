# CSP y headers de seguridad (D117, fases 0 y 1)

Estado: la CSP sigue en `Content-Security-Policy-Report-Only` en `vercel.json`. Se agregaron `Strict-Transport-Security` (`max-age=15552000`, sin `includeSubDomains` ni `preload`) y `Permissions-Policy`. `Referrer-Policy` y `X-Frame-Options` ya existían.

## Por qué no pasa a enforcement todavía

Evidencia estática (build de `dist` y código) de que la política actual cubre la app:

- `dist/index.html` no tiene scripts inline: solo `<script type="module" src="/assets/...">` y `modulepreload` propios. `script-src 'self'` alcanza.
- Sin `eval`, `new Function`, workers, `<iframe>`, `<object>` ni `<embed>` en `src` ni en los chunks de `dist/assets` (las coincidencias de `Function(` son `setFunction(` del motor de fórmulas).
- Estilos inline: `chart.tsx` y sonner inyectan `<style>`; `style-src` conserva `'unsafe-inline'`.
- Fuentes: self-hosted desde el 2026-11-29 (`@fontsource/inter` y `@fontsource/instrument-serif`, servidas desde `/assets`). `style-src` y `font-src` ya no permiten `fonts.googleapis.com` ni `fonts.gstatic.com`.
- Conexiones: `mcp.cloudvalley.vc` (servicio de acceso MCP, pantalla Permitir; `VITE_MCP_ACCESS_ORIGIN`), `api.cloudvalley.vc` (o `VITE_API_BASE_URL`), subidas `PUT` a URLs firmadas v4 de `storage.googleapis.com` (path-style), Cloudflare Turnstile.
- Analytics de Vercel en producción carga `/_vercel/insights/script.js` (mismo origen).
- Imágenes: `https:`, `data:` y `blob:` (recorte de imagen y logo del PDF).
- Google OAuth y Google Sheets son navegaciones de nivel superior: la CSP no las restringe. No hay `<form action>` externo.

Lo que NO se pudo verificar y por eso no se activa:

1. Ningún recorrido autenticado en navegador con la política en enforcement (sin Playwright en esta sesión). Report-Only no tiene `report-uri`, así que tampoco hay telemetría de violaciones reales.
2. `VITE_API_BASE_URL` en Vercel: si apunta a otro host que `api.cloudvalley.vc`, `connect-src` lo bloquearía.
3. Los previews de Vercel inyectan `vercel.live` (barra de feedback): quedaría bloqueado en previews.
4. El logo del PDF hace `fetch` a `logo_url`; si algún logo vive fuera de `storage.googleapis.com`, cae al monograma (degrada, no rompe).
5. El widget de Turnstile real (iframe y desafío interactivo) contra la política.

## Para pasar a enforcement

1. En un preview con la política como `Content-Security-Policy` (no Report-Only), recorrer con la consola abierta: login, magic link, dashboard, Data Room (subida y descarga), planillas, Reporting con PDF, roadmap, Conexiones, admin, `/r` y `/invitacion-fondo` con Turnstile activo. Cero violaciones.
2. Confirmar `VITE_API_BASE_URL` de producción. `*.supabase.co` ya se quitó del CSP el 2026-12-23 al retirar el código heredado de Supabase.
3. Cambiar la clave a `Content-Security-Policy` y mantener un rollback de un commit.
