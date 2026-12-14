import { CONTACT_EMAIL } from "@/lib/connections";

/** El correo de contacto de un aviso se vuelve un enlace `mailto:`; el resto del texto queda como texto de React. */
export function withContactLink(text: string) {
  const parts = text.split(CONTACT_EMAIL);
  return parts.flatMap((part, i) =>
    i === 0
      ? [part]
      : [
          <a key={i} href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2 hover:no-underline">
            {CONTACT_EMAIL}
          </a>,
          part,
        ],
  );
}
