import type { Config } from "tailwindcss";
import tokensTheme from "./tailwind.tokens.config.cjs";

// La app usa el tema estricto (ADR-0033): solo tokens de src/styles/tokens.css, sin paletas ni escalas de Tailwind.
// Es el mismo archivo que usa el lint de estilos, así que lo que pasa el lint es exactamente lo que se dibuja.
// Un cambio de diseño se hace SOLO en src/styles/tokens.css.
export default tokensTheme as Config;
