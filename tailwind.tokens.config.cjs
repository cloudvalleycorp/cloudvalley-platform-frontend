/**
 * Tema de Tailwind limitado a los tokens de CloudValley: sin paletas ni escalas por defecto.
 * Es el tema de la app (tailwind.config.ts lo reexporta) y el del lint de estilos (eslint.styles.config.js):
 * una clase que no exista aquí es una violación y no genera estilo.
 * Los valores viven en src/styles/tokens.css. Aquí solo se nombran; las únicas referencias que no son tokens son
 * variables que publica una librería en tiempo de ejecución (Radix, barra lateral de shadcn, esqueleto).
 */
const animate = require("tailwindcss-animate");

const token = (name) => `var(--${name})`;
// Ancho de diálogo con su tope de pantalla incluido (mismo valor que max-w-viewport): el menor de los dos.
const dialogWidth = (size) => `min(${token(`dialog-w-${size}`)}, calc(100vw - ${token("space-8")}))`;
const tokens = (names) => Object.fromEntries(names.map((name) => [name, token(name)]));

const colors = {
  transparent: "transparent",
  current: "currentColor",
  inherit: "inherit",
  ...tokens([
    "bg", "surface-sidebar", "surface-card", "border", "border-strong",
    "text", "text-secondary", "text-muted",
    "accent", "accent-subtle", "accent-text",
    "nav-active-bg", "nav-active-border", "progress-fill", "progress-track", "pill-bg", "pill-text",
    "btn-primary-bg", "btn-primary-hover", "btn-primary-text",
    "btn-secondary-bg", "btn-secondary-border", "btn-secondary-text", "btn-ghost-text", "btn-ghost-hover-bg",
    "danger", "danger-hover", "danger-subtle", "danger-border", "on-danger",
    "success", "success-subtle", "warning", "warning-subtle", "warning-border",
    "overlay", "border-control",
  ]),
  // Color de cada serie de un grafico: lo publica ChartContainer en tiempo de ejecucion (excepcion BL-04).
  series: "var(--color-bg)",
  "series-border": "var(--color-border)",
};

const spacing = {
  0: "0",
  px: token("border-width"),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 8, 12].map((n) => [n, token(`space-${n}`)])),
};

const controlSizes = { "btn-sm": token("btn-h-sm"), "btn-md": token("btn-h-md"), "btn-lg": token("btn-h-lg"), "control-touch": token("control-h-touch") };
const fieldWidths = { "field-xs": token("field-w-xs"), "field-sm": token("field-w-sm"), "field-md": token("field-w-md"), "field-lg": token("field-w-lg") };
const surfaceWidths = Object.fromEntries(["xs", "sm", "md", "lg", "xl"].map((s) => [`surface-${s}`, token(`surface-w-${s}`)]));

module.exports = {
  darkMode: ["class"],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    colors,
    spacing,
    borderRadius: { none: "0", inherit: "inherit", btn: token("btn-radius"), card: token("card-radius"), nav: token("nav-radius"), pill: token("pill-radius"), full: "9999px" },
    fontFamily: { sans: [token("font-sans")], display: [token("font-display")], mono: [token("font-mono")] },
    fontSize: {
      // Cada tamaño trae su interlineado (el más cercano al que tenía la escala de Tailwind): sin esto todo hereda 1,5.
      ...Object.fromEntries(["xs", "sm", "lg", "xl"].map((s) => [s, [token(`text-${s}`), { lineHeight: token("leading-snug") }]])),
      ...Object.fromEntries(["base", "md"].map((s) => [s, [token(`text-${s}`), { lineHeight: token("leading-normal") }]])),
      ...Object.fromEntries(["sm", "md", "lg"].map((s) => [`display-${s}`, token(`display-${s}`)])),
    },
    fontWeight: { normal: token("font-weight-regular"), medium: token("font-weight-medium"), semibold: token("font-weight-semibold") },
    lineHeight: { tight: token("leading-tight"), snug: token("leading-snug"), normal: token("leading-normal") },
    letterSpacing: { normal: "0", ui: token("tracking-ui"), heading: token("tracking-heading"), code: token("tracking-code") },
    boxShadow: { none: "none", focus: token("focus-ring"), float: token("shadow-float") },
    dropShadow: {},
    backgroundImage: { none: "none" },
    // Colores por defecto de bordes, anillos y su separación: sin esto Tailwind cae en currentColor, azul y blanco.
    borderColor: ({ theme }) => ({ ...theme("colors"), DEFAULT: token("border") }),
    // Anillo por defecto de tinta, igual que --focus-ring (INV-30): el rojo de marca queda solo para errores.
    ringColor: ({ theme }) => ({ ...theme("colors"), DEFAULT: token("text") }),
    ringOffsetColor: ({ theme }) => ({ ...theme("colors"), DEFAULT: token("bg") }),
    maxWidth: {
      0: "0", none: "none", full: "100%", min: "min-content", max: "max-content", fit: "fit-content",
      ...fieldWidths, ...surfaceWidths,
      "dialog-narrow": dialogWidth("narrow"),
      "dialog-regular": dialogWidth("regular"),
      "dialog-xwide": dialogWidth("xwide"),
      "page-narrow": token("page-narrow-w"),
      prose: token("prose-w"),
      assistant: token("assistant-max-w"),
      bubble: token("bubble-max-w"),
      viewport: `calc(100vw - ${token("space-8")})`,
      skeleton: "var(--skeleton-width)",
    },
    extend: {
      width: {
        ...controlSizes, ...fieldWidths, ...surfaceWidths,
        assistant: token("assistant-w"),
        sidebar: "var(--sidebar-width)",
        "sidebar-icon": "var(--sidebar-width-icon)",
        "sidebar-icon-float": `calc(var(--sidebar-width-icon) + ${token("space-4")})`,
        "sidebar-icon-inset": `calc(var(--sidebar-width-icon) + ${token("space-4")} + ${token("border-width")} * 2)`,
        "popover-trigger": "var(--radix-popover-trigger-width)",
        "nav-viewport": "var(--radix-navigation-menu-viewport-width)",
      },
      minWidth: {
        ...controlSizes, ...fieldWidths, ...surfaceWidths,
        menu: token("menu-min-w"),
        "select-trigger": "var(--radix-select-trigger-width)",
      },
      height: {
        ...controlSizes,
        header: token("app-header-h"),
        "select-trigger": "var(--radix-select-trigger-height)",
        "nav-viewport": "var(--radix-navigation-menu-viewport-height)",
      },
      minHeight: {
        ...controlSizes,
        textarea: token("textarea-min-h"),
        tile: token("tile-min-h"),
        captcha: token("captcha-h"),
        "inset-screen": `calc(100svh - ${token("space-4")})`,
      },
      maxHeight: { list: token("list-max-h"), scroll: token("scroll-max-h"), dialog: token("dialog-max-h") },
      inset: { header: token("app-header-h"), sidebar: "var(--sidebar-width)" },
      padding: { "page-offset": token("page-offset-top") },
      scrollMargin: { header: token("app-header-h") },
      scrollPadding: { "field-lg": token("field-w-lg") },
      gridTemplateColumns: {
        "main-aside": `minmax(0, 1fr) minmax(${token("field-w-lg")}, ${token("surface-w-xs")})`,
        "main-aside-fluid": `minmax(0, 1fr) minmax(0, ${token("surface-w-xs")})`,
      },
      // Capa del panel del Asistente: por encima de la barra superior (z-40) y de los diálogos (z-50).
      zIndex: { assistant: "70" },
      keyframes: {
        "accordion-down": { from: { height: "0" }, to: { height: "var(--radix-accordion-content-height)" } },
        "accordion-up": { from: { height: "var(--radix-accordion-content-height)" }, to: { height: "0" } },
        "fade-in": { from: { opacity: "0", transform: `translateY(${token("space-1")})` }, to: { opacity: "1", transform: "translateY(0)" } },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.3s ease-out",
      },
    },
  },
  plugins: [animate],
};
