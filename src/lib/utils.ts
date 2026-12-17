import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// tailwind-merge solo conoce la escala de Tailwind. Con el tema estricto (tailwind.tokens.config.cjs) hay que
// decirle qué nombres de token son tamaño, alto, ancho, radio o sombra: si no, h-6 no pisa a h-btn-lg y
// text-display-md se toma por un color y se descarta frente a text-text. Mantener en línea con ese archivo.
const controls = ["btn-sm", "btn-md", "btn-lg", "control-touch"];
const fields = ["field-xs", "field-sm", "field-md", "field-lg"];
const surfaces = ["surface-xs", "surface-sm", "surface-md", "surface-lg", "surface-xl"];

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["md", "display-sm", "display-md", "display-lg"] }],
      h: [{ h: [...controls, "select-trigger", "nav-viewport"] }],
      "min-h": [{ "min-h": [...controls, "textarea", "tile", "captcha", "inset-screen"] }],
      "max-h": [{ "max-h": ["list", "scroll", "dialog"] }],
      w: [{ w: [...controls, ...fields, ...surfaces, "assistant", "sidebar", "sidebar-icon", "sidebar-icon-float", "sidebar-icon-inset", "popover-trigger", "nav-viewport"] }],
      "min-w": [{ "min-w": [...controls, ...fields, ...surfaces, "menu", "select-trigger"] }],
      "max-w": [{ "max-w": [...fields, ...surfaces, "dialog-narrow", "dialog-regular", "dialog-xwide", "page-narrow", "prose", "assistant", "bubble", "viewport", "skeleton"] }],
      size: [{ size: controls }],
      rounded: [{ rounded: ["btn", "card", "nav", "pill", "inherit"] }],
      "rounded-t": [{ "rounded-t": ["btn", "card", "nav", "pill"] }],
      "rounded-b": [{ "rounded-b": ["btn", "card", "nav", "pill"] }],
      "rounded-l": [{ "rounded-l": ["btn", "card", "nav", "pill"] }],
      "rounded-r": [{ "rounded-r": ["btn", "card", "nav", "pill"] }],
      shadow: [{ shadow: ["float", "focus"] }],
      tracking: [{ tracking: ["ui", "heading", "code"] }],
      z: [{ z: ["assistant"] }],
      top: [{ top: ["header"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
