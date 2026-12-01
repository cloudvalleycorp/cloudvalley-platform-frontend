# Manual de marca: el nombre CloudValley

Versión del 29 de noviembre de 2026. Cubre la tipografía del nombre. El ícono, los colores y la tipografía del resto de la plataforma no cambian.

## Regla
El nombre se escribe **CloudValley**, junto y con C y V mayúsculas, en **Instrument Serif, cursiva, peso 400** (Google Fonts, licencia SIL OFL 1.1).

- Color: el mismo del texto que lo rodea (`#1A1A2E` sobre blanco; en modo oscuro, el color de texto del tema).
- Sin degradado, sombra, contorno ni versalitas.
- Sin espaciado extra entre letras.
- Solo cambia el nombre: el texto que lo acompaña sigue en Geist.

## Dónde se aplica

| Lugar | Cómo | Tamaño |
|---|---|---|
| Ingreso | `<BrandName title className="text-5xl" />` | 48 px |
| Menú lateral y cabecera en pantalla angosta | `<BrandName title className="text-2xl" />` | 24 px |
| Esquina de las pantallas de alta, invitaciones y error | `<BrandName title className="text-xl" />` (componente `BrandMark`) | 20 px |
| Dentro de una frase | `<BrandName />` o `withBrand(texto)` | 1,15 veces el texto que lo rodea |
| Encabezado de los correos | Imagen `public/email/cloudvalley-wordmark.png`, 170 x 39, centrada bajo el ícono | 170 px de ancho |
| Pie del PDF de reportes | Imagen incluida en `src/lib/brandWordmarkPng.ts` | 18 px de alto |

Componentes en `src/components/brand/BrandName.tsx`; estilos `.brand-title` y `.brand-name` en `src/index.css`.

## Por qué en correos y PDF va como imagen
Gmail y Outlook no cargan fuentes web, y el generador de PDF no descarga recursos externos. La imagen mantiene la forma exacta. Siempre lleva el texto alternativo "CloudValley".

## Dónde no se puede aplicar
Título de la pestaña, asunto y remitente de los correos, enlaces `mailto`, metadatos para compartir y avisos que son solo texto: no admiten fuentes. Ahí el nombre va sin formato.

## Fuera de la plataforma
El sitio informativo (www.cloudvalley.vc) se edita en Framer y aplica la misma regla.
