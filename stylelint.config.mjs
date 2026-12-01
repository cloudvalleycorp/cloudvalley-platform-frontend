// Lint de estilos para CSS (npm run lint:styles). Colores, tipografía, medidas, sombras y gradientes solo desde tokens.
const MEASURED = "/^(padding|margin)(-.+)?$|^(row-|column-)?gap$|^border(-.+)?-radius$|^(min-|max-)?(width|height)$|^font-size$/";
// Cualquier número distinto de 0 con px, rem o em.
const RAW_UNIT = "/(?<![\\w.-])-?(?!0*\\.?0+(?:px|rem|em)\\b)(?:\\d+|\\d*\\.\\d+)(?:px|rem|em)\\b/";

export default {
  ignoreFiles: ["src/styles/tokens.css"],
  rules: {
    "color-no-hex": true,
    "color-named": "never",
    "function-disallowed-list": [["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "/gradient$/"]],
    "declaration-property-value-disallowed-list": [{ [MEASURED]: [RAW_UNIT] }],
    "declaration-property-value-allowed-list": [
      {
        "font-family": ["/^var\\(--font-(sans|display)\\)$/"],
        "box-shadow": ["var(--focus-ring)"],
      },
    ],
  },
};
