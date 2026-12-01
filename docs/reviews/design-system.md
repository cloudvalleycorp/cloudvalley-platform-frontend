# Revisión de diseño: /design-system y src/components/ds

Fecha: 2026-11-29. Rama `rebrand/premium` (worktree `frontend-invitacion`). Revisión de solo lectura contra el skill `cloudvalley-brand` (SKILL.md, tokens.css, components.md, reference.png), `docs/scope-lanzamiento.md` y el skill `cloudvalley-voice`. No se editó código.

## Veredicto: CON CAMBIOS

Hay dos P0 de accesibilidad (WCAG 1.4.11, contraste de elementos que no son texto): el anillo de foco y el contorno de Checkbox y Switch sin marcar. Ninguno se arregla dentro de los componentes: los dos vienen de valores del skill (`--focus-ring` y `--border-strong`), así que la corrección es una decisión de tokens.

## 1. Objetivo y alcance

- Objetivo: confirmar que los componentes base cumplen el sistema visual y la accesibilidad antes de migrar las secciones.
- Alcance: `/design-system` es una página interna que solo existe en desarrollo, y los componentes de `components.md` cuentan como "componentes base" (scope, "Aclaración registrada"). No existe `docs/flows/design-system.md`, y no corresponde que exista porque no es una pantalla del producto. El punto 7 (flujo) solo se revisó contra la voz.

## 2. Evidencia y método

- Un navegador Chromium con un script de Playwright (`scratchpad/review/review.cjs`) contra `http://localhost:8081/design-system`. Capturas en claro y oscuro a 1440 y 390 px, contraste calculado desde los estilos computados de cada nodo de texto, contraste de lo que no es texto, hover y foco reales con teclado, emulación táctil (`pointer: coarse` confirmado), CLS en carga fría y fuentes reales de cada nodo por CDP (`CSS.getPlatformFontsForNode`).
- `node scripts/lint/styles.mjs --list`: 0 violaciones en `src/components/ds/*`, `src/pages/DesignSystem.*` y `src/styles/*`. El comando sale con 1 por violaciones en otros archivos que todavía no se migraron.
- Grep de valores sueltos en ds y en la página: solo aparecen los `1px` de borde que pide la especificación y dos media queries en px (ver P2-10).

Capturas propias (carpeta temporal de la sesión; se borran si se limpia el directorio temporal): `C:\Users\mabus\AppData\Local\Temp\claude\08133ffe779b7d63\37905825-11b4-493f-9cd7-d9f6b091f0ef\scratchpad\review\`
- `rev_1440_claro_full.png`, `rev_1440_oscuro_full.png`, `rev_390_claro_full.png`, `rev_390_oscuro_full.png`
- `rev_{1440,390}_{claro,oscuro}_composicion.png` (comparación con reference.png)
- `rev_1440_{claro,oscuro}_foco_boton.png` (foco real en "Exportar")
- `results.json` (todas las mediciones)

Capturas del arquitecto reutilizadas como apoyo: `...\scratchpad\ds\dsshots\` (con el área táctil en `dsshots-coarse`).

## 3. Lo que pasa (PASS)

| Comprobación | Resultado |
|---|---|
| Contraste AA del texto, claro y oscuro, 1440 y 390 | PASS: 0 fallas. Los peores pares en claro: `--success` sobre `--success-subtle` 4,79; `--text-muted` sobre blanco 4,80; `--warning` sobre `--warning-subtle` 4,84. En oscuro el peor es 6,32 (`--danger` sobre la tarjeta). El texto deshabilitado está exento |
| Solo tokens | PASS: lint:styles con 0 en los archivos del arquitecto (su afirmación es cierta) |
| Paletas prohibidas (slate, gray, zinc, neutral, azul, violeta) | PASS: no aparecen en ds ni en la página |
| Acento | PASS: solo en el Badge de contexto, el ícono del NavItem activo, el subrayado del ActionLink actual y el anillo de foco |
| Serif | PASS: carga Instrument Serif 400 recta y cursiva, siempre en peso 400. Se usa en el título de página, las cifras y el saludo. Nunca en botones, labels, nav ni tablas |
| Fuentes cargadas | PASS: CDP muestra solo fuentes web en h1, cifras, botones y texto. No se ve el respaldo en las capturas |
| Área táctil 44 px | PASS en 112 de 114 controles con `pointer: coarse`. Inputs y selects miden 44 px. Las 2 excepciones están en P1-2: la afirmación de "44 px en todo control" no es cierta del todo |
| Desborde horizontal a 390 px | PASS: no hay |
| Componentes fuera de components.md | PASS: no hay. CardMessage, CardRows, NavList, ProgressGroup, TaskList, TaskListEmpty, CheckboxBox y las variantes de Input son piezas de los componentes que ya están listados |
| Estados en el catálogo | PASS: reposo, hover, foco, deshabilitado, cargando, vacío y error aparecen en cada componente que los tiene |
| Voz | PASS: todo el texto usa tú, sin voseo, sin "usted", sin guiones largos ni signos de exclamación |

## 4. Hallazgos

### P0 (rompe la accesibilidad)

**P0-1. El anillo de foco no se distingue: 1,39:1 en claro y 1,18:1 en oscuro (hace falta 3:1).**
`src/styles/tokens.css:41`: `--focus-ring:0 0 0 3px rgb(184 64 43 / .22);`. Todos los componentes ponen `outline: none` y dependen solo de este anillo: `Button.module.css:19,94-97`, `ActionLink.module.css:18,35-38`, `Card.module.css:30,38-41`, `NavItem.module.css:17,50-53`, `Checkbox.module.css:56,86,111-116`, `Input.module.css:34,42-46`, `TaskRow.module.css:49,52-55`. La captura `rev_1440_oscuro_foco_boton.png` muestra el foco en "Exportar" casi invisible. Corresponde a uno de los pendientes del arquitecto ("foco con contraste menor a 3:1") y al punto 4 de `docs/color-mapping.md`. Como components.md:20 dice que el foco no cambia en oscuro, la decisión va al skill. Recomendación lista para aceptar: `--focus-ring:0 0 0 2px var(--bg), 0 0 0 4px var(--accent)`, un acento opaco con separación, que da 5,5:1 en claro y entre 5,6 y 6,3:1 en oscuro. Eso entra en el alcance: "Accesibilidad: foco visible".

**P0-2. Checkbox y Switch sin marcar no tienen contorno visible: 1,49:1 en claro y 1,70 a 1,92:1 en oscuro.**
- Checkbox: `Checkbox.module.css:51`, borde `--border-strong`.
- Switch apagado: `Checkbox.module.css:84`, el track va en `--border-strong` contra el fondo, y en `:94` el thumb va en `--surface-card` contra el track, también a 1,49:1.

En estos controles el contorno es lo único que muestra que el control existe y en qué estado está, así que falla 1.4.11. Es el pendiente "bordes de campos" del arquitecto. Recomendación lista para aceptar: un token de borde de control de al menos 3:1, por ejemplo `--border-control` con `#78716C` en claro (4,8:1) y `#78716C` en oscuro (alrededor de 3,6:1 sobre `#1C1917`), usado en Checkbox, en el track apagado del Switch y en Input (P1-1). `--border-strong` queda para separar superficies.

### P1

**P1-1. El borde de Input está a 1,49:1 en claro y 1,92:1 en oscuro.** `Input.module.css:27`. Pasó de `--input`, que daba 3,29:1, a 1,49:1 (`docs/color-mapping.md` §7.5): es una regresión. Lo clasifico como P1 y no como P0 porque el campo siempre lleva un label visible encima. Se arregla con el mismo token de P0-2.

**P1-2. El texto que se puede pulsar en TaskRow no tiene área táctil.** `TaskRow.tsx:39`: el `<button>` del texto mide 199x21 con puntero grueso y no lleva `hit-target`. Medición en `results.json`, campo `coarse.small`. Desmiente la afirmación de "44 px en todo control" (SKILL.md, checklist). Recomendación: agregar `hit-target` y un alto mínimo de fila. Además, el hover pinta toda la fila (`TaskRow.module.css:28-30`) pero solo el texto responde al clic.

**P1-3. StatTile interactiva oculta la cifra al lector de pantalla.** `StatTile.tsx:106`: `aria-label={label}` reemplaza el contenido, así que se anuncia "Revenue, botón" sin "$48.2k" ni el delta. Recomendación: quitar el `aria-label` o armarlo con label, cifra y delta.

**P1-4. La cifra va en cursiva y la referencia la muestra recta.** `StatTile.module.css:65`, también `DesignSystem.module.css:26,165,241`. SKILL.md:71 ("Solo peso 400 y cursiva") se puede leer de dos formas. En reference.png "72", "$48.2k", "14 meses" y "3.4x" están en Instrument Serif recta. Lo pongo en P1 porque toca cada KPI de todas las secciones y conviene cerrarlo antes de migrar la primera, para no rehacer trabajo. Recomendación lista para aceptar: recta, como la referencia, y aclarar el skill así: "peso 400; recta en cifras, cursiva solo en el nombre de la marca".

**P1-5. La paleta de gráficos está en el código aunque el alcance la excluye.** `src/styles/tokens.css:67` y `:88` (`--chart-1` a `--chart-4`). El scope dice "No entra: ... la paleta de gráficos, salvo que Métricas no se pueda migrar sin ella". Ningún archivo la usa (grep) y figura como BL-04 en el backlog. Además, `--chart-2` (`#9A3423`) es `--accent-text` y contradice el comentario "sin acento". Recomendación: quitarla de `tokens.css` hasta que Métricas la necesite y el dueño la apruebe en el chat.

### P2

1. **La pill se pierde sobre la barra lateral** (pendiente del arquitecto): el Badge neutral "Seed" tiene el mismo fondo que la barra, 1,00:1 en claro (`DesignSystem.tsx:445`, `Badge.module.css:28-31`). El texto se lee (6,99:1), pero la forma desaparece. En la referencia la pill es blanca con borde. Hace falta una variante o un token de pill sobre la barra.
2. **El hover de NavItem no se ve en claro** (pendiente del arquitecto): `NavItem.module.css:35-38` usa `--btn-ghost-hover-bg`, que en claro es igual a `--surface-sidebar` (#F5F5F4, 1,00:1). Lo comprobé con hover real. Solo cambia el color del texto. El defecto está en components.md:98, que prescribe ese valor.
3. **El saludo va en la serif y la referencia lo muestra en Inter** (pendiente del arquitecto): `DesignSystem.module.css:237-245`. El skill lo permite (SKILL.md:73), así que no es una violación. Hace falta una decisión.
4. **El delta del héroe es verde y en la referencia es un badge en acento** (pendiente del arquitecto): `StatTile.tsx:72`, `DesignSystem.tsx:515`. El código sigue SKILL.md:19-22, que no permite acento en un delta. La que se contradice es components.md:122. Recomendación: conservar success y corregir components.md.
5. **La precarga de la serif apunta al archivo equivocado** (pendiente del arquitecto): `vite.config.ts:8` precarga `instrument-serif-latin-400-normal`, pero las cifras, el título y la marca usan la cursiva (`StatTile.module.css:65`, `index.css:272`). En una carga fría local medí un CLS de 0,0003 a los 891 ms en "72", "$48.2k" y "/100": es chico, pero existe. Hay que precargar el archivo que se usa (cursiva o recta, según P1-4).
6. **Animaciones** (pendiente del arquitecto): quitarlas de ds es correcto, porque las animaciones no entran en el alcance. Pero sigue la regla global `* { transition-colors duration-200 }` (`src/index.css:219`), que anima ds sin respetar `prefers-reduced-motion` (lo medí a mitad de transición en el hover). Además, `Loader2` queda quieto (`Button.tsx:36`). Un spinner animado no entra: va al backlog si se quiere.
7. **Destinos del mapeo** (pendiente del arquitecto, `docs/color-mapping.md` §7): los puntos 4 y 5 quedan cubiertos por P0-1, P0-2 y P1-1. Los puntos 1 (gris del logo), 2 (botón rojo de los correos, que contradice SKILL.md:21 pero sigue la decisión "correos como el login"), 3 (gráficos, ver P1-5) y 6 (opacidades) son decisiones del dueño, sin riesgo de accesibilidad.
8. **El botón cambia de ancho al cargar:** "Guardar" pasa de 83 a 107 px porque se agrega el spinner (`Button.tsx:35-39`). Es un salto de layout en el estado Cargando.
9. **Valores heredados de la capa vieja:** `body { letter-spacing: -0.011em }` (`index.css:235`) y `h1-h6 { -0.02em; 500 }` (`index.css:238-241`) llegan a las piezas de ds que no fijan su propio tracking: Badge, label de Input, TaskRow, ProgressBar, label de Checkbox y `.subTitle`.
10. **Tokens usados para otra cosa:** el ícono del Badge mide `--text-xs` (`Badge.module.css:18-19`), el ícono del delta mide `--text-sm` (`StatTile.module.css:46-47`; el skill pide `--icon-sm`), el label de Checkbox usa `--checkbox-size` como line-height (`Checkbox.module.css:19`) y la página tiene breakpoints en px (`DesignSystem.module.css:265,279`; no hay token de breakpoint).
11. **TaskRow deshabilitada queda con doble opacidad:** `TaskRow.module.css:62-64` y `Checkbox.module.css:118-121` se multiplican, así que la casilla queda al 25 %.
12. **`asChild` deshabilitado sigue navegando:** `Button.tsx:45-47` y `Card.tsx:46-51` ponen `aria-disabled`, pero no cancelan el clic del Link.
13. **La composición de referencia no usa el componente:** `DesignSystem.tsx:507-520` arma el héroe a mano en lugar de usar `StatTile variant="hero"`, así que la comparación no prueba el componente. "Nubo" va en peso 600 (`DesignSystem.module.css:218`), que el skill reserva para los títulos de sección. Falta el cuadrado del logo.
14. **Hay seis primary en una vista** (`DesignSystem.tsx:154-196`). La excepción está documentada en el catálogo y la composición no tiene ninguna. Se acepta para esta página interna.
15. **Voz, estados vacíos y error:** `CardMessage` vacío y `TaskListEmpty` (`Card.tsx:69-82`, `TaskRow.tsx:64-66`) no tienen lugar para un botón (regla 6 de la voz). Los mensajes por defecto "No se pudo cargar" (`StatTile.tsx:45`, `ProgressBar.tsx:16`) y "Error al cargar" (`DesignSystem.tsx:379`) no dicen cómo resolverlo (regla 10). StatTile en error no ofrece reintentar.

## 5. Comparación con reference.png

- Coinciden: la jerarquía (título de tarjeta en `--text-md` 500 secundario), la densidad, los radios (tarjeta de 16 y nav de 10), el NavItem activo blanco con borde, las barras en tinta, las pills de TaskRow y el badge de contexto en acento.
- Difieren: la cifra en cursiva (P1-4), el saludo en la serif (P2-3), el delta verde (P2-4), la pill "Seed" sin forma (P2-1), la falta del logo y el "/100" más separado de la cifra (`gap` de `.typeSample`).
- En oscuro: la tarjeta queda un tono por encima del fondo y el borde la delimita, como pide components.md.

## 6. Cambios hechos

Ninguno en el código. Solo se escribió este archivo.

## 7. Bloqueos y próximos pasos

1. El dueño decide los tokens de P0-1 y P0-2 (más P1-1). Esos tokens van al skill y a `src/styles/tokens.css`.
2. Se corrigen P1-2 y P1-3 en ds, y se decide P1-4 antes de migrar la primera sección.
3. P1-5: se quita la paleta de gráficos o se aprueba en el chat.
4. No se probó: Safari ni Firefox, lectores de pantalla reales, la build de producción (para ver la precarga) ni una red lenta para medir el CLS.

---

# Segunda revisión (2026-11-29, tras las correcciones del arquitecto)

## Veredicto: CON CAMBIOS

Se cerraron los dos P0 y los P1-1, P1-2, P1-3 y P1-5. Las decisiones del dueño están aplicadas (cursiva y recta, delta neutro). Queda abierto un P1 nuevo, que aparece con la decisión del delta neutro: la flecha es lo único que da la dirección y el lector de pantalla no la anuncia. Mientras haya un P1 abierto, el veredicto es "con cambios".

## Método

Solo lectura. Un script de Playwright (`scratchpad/review2/review2.cjs`) contra `http://localhost:8081/design-system`, en claro y oscuro a 1440 y 390 px, con emulación táctil (`pointer: coarse` confirmado) y fuentes reales por CDP. Las mediciones están en `results2.json`. No se levantó ni se detuvo ningún servidor ni se corrió el build. `lint:styles` da 0 violaciones en `src/components/ds`, `src/pages/DesignSystem.*` y `src/styles`.

Capturas (carpeta temporal de la sesión): `C:/Users/mabus/AppData/Local/Temp/claude/08133ffe779b7d63/37905825-11b4-493f-9cd7-d9f6b091f0ef/scratchpad/review2/`
- `r2_{1440,390}_{claro,oscuro}_full.png` y `r2_{1440,390}_{claro,oscuro}_composicion.png`
- `r2_{claro,oscuro}_foco_{boton,checkbox,switch,stattile}.png` (foco real con teclado)
- `r2_{claro,oscuro}_{checkbox_switch,input,stattile,taskrow}.png` y `r2_390_tactil_taskrow.png`

## Cierre de los hallazgos anteriores (medido)

| Hallazgo | Estado | Evidencia |
|---|---|---|
| P0-1 foco | CERRADO | `tokens.css:41,88`, anillo doble opaco. El anillo exterior contra lo que lo rodea mide 5,52:1 en claro (5,06 sobre la barra lateral) y 6,28:1 en oscuro (5,56 sobre la tarjeta). Lo medí en los 18 ejemplos con foco forzado y en 4 con foco real (`:focus-visible` verdadero) |
| P0-2 Checkbox y Switch | CERRADO | `--border-control` (`Checkbox.module.css:51,84`). Casilla: 4,8:1 en claro (4,4 sobre la fila en hover) y 3,65:1 en oscuro (3,16 sobre la fila en hover, 4,12 sobre el fondo). Track apagado: 4,8 y 4,12. Thumb contra el track: 4,8 y 3,65 |
| P1-1 borde de Input | CERRADO | `Input.module.css:27`: 4,8:1 en claro y 4,12:1 en oscuro, en input, textarea y select |
| P1-2 TaskRow táctil | CERRADO | `TaskRow.tsx:39` lleva `hit-target`: el `::after` mide 199x44. Con puntero grueso quedan 0 de 112 controles por debajo de 44 px |
| P1-3 StatTile interactiva | CERRADO | Sin `aria-label` (`StatTile.tsx:104-108`). El nombre accesible es "Revenue +12% vs. sep. $48.2k" |
| P1-4 cursiva de las cifras | CERRADO por decisión | La cifra héroe de 72 px, el h1 y el saludo van en cursiva. Las cifras de 40 px van rectas y con `tabular-nums` (`StatTile.module.css:59-75`). Siempre en peso 400. CDP: solo Instrument Serif web, en sus dos estilos |
| P1-5 `--chart-*` | CERRADO | No figura en `tokens.css` y las variables computadas están vacías en ambos temas. No hay usos en `src` ni en `tailwind.config.ts` |
| P2-3 saludo y P2-4 delta | CERRADOS por decisión | El saludo usa la serif cursiva (SKILL.md:75-76). El delta usa `--text-secondary` en ambos temas y, en el héroe, un Badge neutral. No usa verde ni acento |

## Densidad contra la referencia (composición a 1440 px; ambos temas son iguales)

StatTile en tarjeta: 76 px (referencia 78), con padding vertical de 16. Readiness: 282 px (referencia ~278). Paso entre barras: 33 px (referencia ~32). Entre tarjetas: 16 px, en ambas direcciones. Padding lateral de las tarjetas: 24 px. Filas de TaskRow: 55,6 a 56,6 px. Todo queda dentro de la tolerancia: PASS. A 390 px el label de ProgressBar se parte en dos líneas y el paso sube a 43,5. Está hecho a propósito (`ProgressBar.module.css:4-5`) y no hay desborde horizontal.

## Hallazgos de esta revisión

### P0
Ninguno.

### P1
**P1-6 (nuevo). La dirección del delta no llega al lector de pantalla.** `StatTile.tsx:31-35`: la flecha lleva `aria-hidden` y no hay ningún texto alternativo. Con la regla nueva ("signo o flecha y texto"), un delta como "8 pts" con `trend: "up"` se anuncia sin dirección. El árbol accesible del héroe dice "Readiness score 72 /100 8 pts" (`DesignSystem.tsx:125` y `:505-506`). Incumple WCAG 1.1.1 y 1.3.1. Es P1 y no P0 porque la cifra sí se lee y lo que se pierde es la tendencia. Recomendación lista para aceptar: si `trend` es `up` o `down`, agregar al lado de la flecha un texto oculto a la vista ("sube" o "baja"). La otra opción es exigir el signo dentro de `delta.text` y aclararlo en components.md:124. Entra en el alcance, porque es accesibilidad.

### P2 (siguen abiertos, sin regresiones nuevas)
1. La pill "Seed" sobre la barra lateral sigue en 1,00:1 en claro y 1,15:1 en oscuro, sin borde (`DesignSystem.tsx:435`, `Badge.module.css:28-31`). Es el P2-1 anterior.
2. El hover de NavItem no se ve en claro, porque components.md:100 prescribe el mismo tono que la barra. Es el P2-2.
3. La precarga sigue apuntando solo a la serif recta (`vite.config.ts:8`). El héroe, el h1 y el saludo usan la cursiva. Medí un CLS en frío de 0,0005 a 1440 y de 0,0026 a 390, a los ~900 ms, sobre "72" y "$48.2k". Recomendación: precargar también `instrument-serif-latin-400-italic`. Es el P2-5.
4. Siguen igual: la transición global sin `prefers-reduced-motion` (`index.css:219`), el ancho del botón en Cargando (`Button.tsx:35-39`), los íconos medidos con tokens de texto (`StatTile.module.css:53-54`, `Badge.module.css:18-19`), la doble opacidad de TaskRow deshabilitada (`TaskRow.module.css:62-64`), `asChild` deshabilitado que sigue navegando (`Card.tsx:46-51`), un vacío sin lugar para una acción (`Card.tsx:69-82`, `TaskRow.tsx:64-66`) y los errores por defecto "No se pudo cargar" sin la salida (`StatTile.tsx:45`, `ProgressBar.tsx:16`). Son los P2-6 y P2-8 a P2-15.
5. Nuevo, menor: el "72" de la composición se arma a mano y queda sin `tabular-nums` (`DesignSystem.module.css:163-169`, `DesignSystem.tsx:497-511`). La nota de la página lo justifica porque StatTile héroe no admite las barras dentro, pero así la comparación sigue sin probar el componente (P2-13).

## Alcance

No encontré cambios fuera del alcance. Se quitó la paleta de gráficos, no hay animaciones nuevas, `ds/index.ts` exporta las mismas piezas de components.md y los tokens nuevos cubren los "(falta token)" del skill. Contraste del texto: 0 fallas en los 4 escenarios. El peor caso en claro es 4,79 y en oscuro 6,32. Hay 5 primary en el catálogo (antes 6) y 0 en la composición.

## Próximo paso

Corregir P1-6 en `StatTile.tsx` (y en la composición), y volver a medir solo el árbol accesible del delta. Con eso, el veredicto puede pasar a aprobado. Los P2 no bloquean.
