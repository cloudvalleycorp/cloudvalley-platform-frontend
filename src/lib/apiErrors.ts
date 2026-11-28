// Las funciones del backend responden { error: <código estable>, message: <español llano> }.
// Se muestra siempre `message`. Un `error` que no es una frase (un código como duplicate_metric) nunca se muestra tal cual.
export function backendMessage(data: unknown, fallback: string): string {
  const d = data as { error?: unknown; message?: unknown } | null | undefined;
  if (typeof d?.message === "string" && d.message.trim()) return d.message;
  if (typeof d?.error === "string" && /\s/.test(d.error.trim())) return d.error;
  return fallback;
}

// Textos que el backend manda para el usuario y que se dicen de otra forma en la pantalla: "startup" y no "empresa",
// sin frases prohibidas y sin mandar a nadie que no esté en la pantalla. Lo ideal es que el backend mande un código.
export function userText(text: string | null | undefined): string | null {
  if (!text) return null;
  let t = text.trim();
  if (/soporte/i.test(t)) {
    return "Esta planilla tiene conexiones anteriores duplicadas. Elimina las duplicadas en «Conexiones anteriores» y vuelve a analizarla.";
  }
  if (/Ocurrió un error inesperado/i.test(t)) t = t.replace(/Ocurrió un error inesperado de nuestro lado\.?/i, "No pudimos terminar la actualización.");
  return t.replace(/\bempresas\b/gi, "startups").replace(/\bempresa\b/gi, "startup").replace(/ \(UTC\)/g, "").replace(/«enabled»/g, "la actualización");
}
