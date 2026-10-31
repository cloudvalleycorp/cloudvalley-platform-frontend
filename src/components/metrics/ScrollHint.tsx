import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
  children: ReactNode;
  /** Clases del contenedor externo. */
  className?: string;
  /** Clases de la región que hace scroll. */
  scrollClassName?: string;
  /** Si se pasa, la región que hace scroll es un `region` enfocable con ese nombre. */
  label?: string;
};

// Región con scroll horizontal: si hay contenido fuera de vista a la derecha, el borde se desvanece
// y queda visible que hay más. Los listeners se registran una vez; el contenido se vuelve a medir
// en cada render y cuando cambia el tamaño de la región o de su contenido.
export function ScrollHint({ children, className, scrollClassName, label }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [more, setMore] = useState(false);
  const measure = useRef<() => void>(() => {});

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure.current = () => setMore(el.scrollWidth - el.scrollLeft - el.clientWidth > 4);
    const onChange = () => measure.current();
    onChange();
    el.addEventListener("scroll", onChange, { passive: true });
    window.addEventListener("resize", onChange);
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(onChange);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
    }
    return () => {
      el.removeEventListener("scroll", onChange);
      window.removeEventListener("resize", onChange);
      ro?.disconnect();
    };
  }, []);

  useEffect(() => {
    measure.current();
  });

  return (
    <div className={cn("relative", className)}>
      <div
        ref={ref}
        {...(label ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}
        className={cn("overflow-x-auto", scrollClassName)}
      >
        {children}
      </div>
      {more && (
        <div
          data-testid="scroll-hint"
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 h-full w-10 rounded-r-lg bg-gradient-to-l from-background to-transparent"
        />
      )}
    </div>
  );
}
