import { useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import styles from "./ThirdPartyText.module.css";

export interface ThirdPartyTextProps {
  /**
   * Rótulo de origen, fijo y escrito por el producto ("Texto propuesto por la IA", "Dice hoy"). Va arriba y fuera
   * del recuadro: nunca sale del texto del tercero.
   */
  label: string;
  /** Título escrito por el tercero. Texto plano, en peso 400 como el texto (no se lee como encabezado del sistema). */
  title?: string | null;
  /** Texto escrito por el tercero (otra persona o una IA). Solo texto plano: nunca HTML, Markdown ni elementos. */
  text: string | null | undefined;
  className?: string;
}

/** Cualquier valor que no sea string (un objeto mal formado de la API) se muestra como texto vacío, nunca se interpreta. */
const plain = (v: unknown): string =>
  // También se quitan los caracteres de control de dirección (U+202A a U+202E y U+2066 a U+2069): no reordenan ni invierten el texto.
  typeof v === "string" ? v.replace(/[\u202A-\u202E\u2066-\u2069]/g, "") : "";

/**
 * Recuadro de texto de terceros (components.md, "Recuadro de tercero"; flujo Memoria, vacío 6 y CA-27).
 * Muestra lo que escribió otra persona o una IA sin que se lea como interfaz del sistema: borde neutro, sin colores
 * ni íconos de estado, rótulo de origen fuera del texto, sin enlaces activos y con corte y desplazamiento seguros.
 */
export function ThirdPartyText({ label, title, text, className }: ThirdPartyTextProps) {
  const labelId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  const shownTitle = plain(title);
  const shownText = plain(text);

  // Solo si el texto desborda, el recuadro entra en el orden de tabulación para poder desplazarlo con teclado.
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setScrollable(el.scrollHeight > el.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [shownTitle, shownText]);

  // Sin título ni texto no hay nada que mostrar: no se dibuja un recuadro vacío que parezca una falla.
  if (!shownTitle && !shownText) return null;

  return (
    // Con desplazamiento el recuadro ya es la región con nombre: el grupo se omite para no anunciar el rótulo dos veces.
    <div className={cn(styles.root, className)} role={scrollable ? undefined : "group"} aria-labelledby={scrollable ? undefined : labelId}>
      <p id={labelId} className={styles.label}>
        {label}
      </p>
      <div
        ref={boxRef}
        className={styles.box}
        dir="auto"
        tabIndex={scrollable ? 0 : undefined}
        role={scrollable ? "region" : undefined}
        aria-labelledby={scrollable ? labelId : undefined}
        data-third-party=""
      >
        {shownTitle && <p className={styles.title}>{shownTitle}</p>}
        <p className={styles.text}>{shownText}</p>
      </div>
    </div>
  );
}
