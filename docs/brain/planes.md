# Planes

Fuente única para cualquier texto sobre planes. Negocio: D89 a D94, D105 a D107, D109, D115 y D125. Textos fijos: `src/lib/planCopy.ts`.

| | Basic | Premium |
|---|---|---|
| Incluye | Data Room, Reporting, Roadmap, carga manual de datos y Asistente (solo si está disponible en la cuenta) | Todo Basic, más subir planillas .xlsx, .xls y .csv y conectar Google Sheets, con propuesta de a qué métrica va cada dato |
| No incluye | Lectura de planillas y archivos con IA | Sin exclusiones definidas |
| Consultas de IA por mes | Cupo chico que carga el admin | Cupo mayor que carga el admin |
| Tamaño máximo de archivo | 25 MB (`DEFAULT_MAX_UPLOAD_BYTES`) | 25 MB |
| En el lanzamiento | Sin cobro y sin vencimiento (D115) | Aparece, no se otorga (D125) |

## Reglas
- Plan, pagador (startup, fondo o concesión del admin) y vigencia los fija el admin. El cobro es fuera de la plataforma.
- El plan efectivo lo calcula el servidor.
- Si Premium termina, se conserva todo lo cargado y los reportes; solo se pierde la carga nueva con IA.
- La startup no ve el nombre del fondo que la cubre: ve "Tu conexión".
- Cupo provisional del piloto: 100 consultas por mes por cuenta (D109). Ver PA-04.

## Qué ve el usuario cuando algo no está en su plan
- Tu plan: un solo bloque Premium, en presente, con lo que suma y un único contacto, "Hablar sobre Premium" (correo a team@cloudvalley.vc). Sin precios, sin Comprar, sin urgencia.
- Fuentes en Basic: "Esta función es parte de Premium. Ver tu plan".
- Miembro: "El plan lo gestiona el dueño de tu startup."
- Asistente no disponible: "El Asistente no está disponible en tu cuenta por ahora."
- Plan sin verificar: "No pudimos verificar tu plan en este momento. Tus datos no cambian. Vuelve a intentarlo en unos segundos."
