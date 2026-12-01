# ADR-0041: Guardián único para las secciones de la startup

- Fecha: 2026-12-01
- Estado: vigente (decisión del dueño: "corrígelo")
- Secciones afectadas: Roadmap, Métricas, Fuentes, Editor de reportes y Data Room de la startup
- Relacionada con: ADR-0040 (unirme antes que crear)

## Contexto
Una cuenta de startup sin organización ("Aún no tienes una startup") veía esa pantalla solo en el Dashboard y en Reportes. En las otras secciones llegaba por el menú o por enlace directo y encontraba datos vacíos y acciones que no hacían nada. Al intentar subir un documento no pasaba nada y no aparecía ningún error, porque el código salía en silencio cuando faltaba la startup. Cada pantalla decidía por su cuenta y cuatro lo habían olvidado.

## Decisión
Un único guardián, `RequireStartup`, envuelve las rutas de la startup. Si la cuenta es de startup, tiene sesión y no tiene organización, muestra siempre la misma pantalla "Aún no tienes una startup" y la sección ni se monta. Con sesión en carga, sin sesión u otro rol no decide: la página sigue redirigiendo o mostrando "no es tu área". Una prueba obliga a clasificar cada ruta nueva: o va envuelta o se declara que resuelve el caso por sí misma.

## Alternativas descartadas
- Parchear solo el Data Room: dejaba tres secciones iguales.
- Agregar un mensaje en cada acción que retorna en silencio: trata el síntoma y deja secciones vacías.

## Consecuencias
Una sección nueva de la startup no puede olvidarse del caso sin organización. El registro público sigue cerrado (ADR-0040 y D108): quien no tiene startup se une con un código o escribe al equipo.

## Análisis de cambio
1. Sentido común: un fallo no puede parecer una acción que no hizo nada. 2. Clics: iguales, y quien no tiene startup ve de inmediato qué hacer. 3. Roles: solo startup sin organización; fondo y admin no cambian. 4. Estética: se reutiliza la pantalla existente, sin estilos nuevos. 5. Coherencia: no contradice ADR-0040.
