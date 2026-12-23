import { Fragment } from "react";
import { MARK_CLOSE, MARK_OPEN } from "@/lib/memoriaText";

/**
 * Pinta una frase del catálogo y envuelve cada texto de tercero (marcado con `markThirdParty`) en <bdi>:
 * un nombre con letras de otra dirección no reordena el resto de la oración. Todo sigue siendo texto plano.
 * `strong`: lo marcado va en negrita (peso medio del sistema), para el aviso de Editar.
 */
export function Marked({ text, strong = false }: { text: string; strong?: boolean }) {
  const [first, ...rest] = text.split(MARK_OPEN);
  return (
    <>
      {first}
      {rest.map((chunk, i) => {
        const [marked, ...after] = chunk.split(MARK_CLOSE);
        return (
          <Fragment key={i}>
            <bdi className={strong ? "font-medium" : undefined}>{marked}</bdi>
            {after.join(MARK_CLOSE)}
          </Fragment>
        );
      })}
    </>
  );
}
