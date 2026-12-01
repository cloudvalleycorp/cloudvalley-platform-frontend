import { Fragment, ReactNode } from "react";
import { cn } from "@/lib/utils";

const NAME = "CloudValley";

// El nombre de la marca usa Instrument Serif en cursiva (docs/manual-de-marca.md). Solo cambia la fuente: sigue siendo texto.
// `title` es para encabezados y menú (toma el tamaño de `className`); dentro de una frase se ajusta al texto. Color del texto, sin efectos.
export function BrandName({ title = false, className }: { title?: boolean; className?: string }) {
  return <span className={cn(title ? "brand-title" : "brand-name", className)}>{NAME}</span>;
}

// Aplica la fuente de marca a cada "CloudValley" de un texto. Lo que no es texto o no lo menciona vuelve igual.
export function withBrand(content: ReactNode): ReactNode {
  if (typeof content !== "string" || !content.includes(NAME)) return content;
  return content.split(NAME).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <BrandName />}
      {part}
    </Fragment>
  ));
}
