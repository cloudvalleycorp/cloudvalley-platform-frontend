// Lint de estilos (npm run lint:styles). Separado de eslint.config.js para que `npm run lint` siga midiendo lo de siempre.
import { fileURLToPath } from "node:url";
import tailwind from "eslint-plugin-tailwindcss";
import tseslint from "typescript-eslint";

// El plugin busca tailwindcss desde la carpeta de esta ruta: tiene que ser absoluta.
const tokensTheme = fileURLToPath(new URL("./tailwind.tokens.config.cjs", import.meta.url));

export const STYLE_IGNORES = [
  "src/styles/tokens.css",
  "**/*.test.*",
  "**/*.spec.*",
  "**/*.stories.*",
  "**/__tests__/**",
  "**/__mocks__/**",
  "src/test/**",
  "src/tests/**",
];

export default [
  { ignores: STYLE_IGNORES },
  {
    files: ["src/**/*.{ts,tsx,js,jsx}"],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    // Los comentarios eslint-disable no sirven para saltarse estas reglas.
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
    plugins: { tailwindcss: tailwind },
    settings: { tailwindcss: { config: tokensTheme, callees: ["cn", "cva", "clsx"] } },
    rules: {
      "tailwindcss/no-arbitrary-value": "error",
      "tailwindcss/no-custom-classname": ["error", { whitelist: ["brand-name", "brand-title", "app-shell", "dark", "hit-target", "hit-target-unclip", "control-h", "auth-links", "page-container", "page-container-narrow"] }],
    },
  },
];
