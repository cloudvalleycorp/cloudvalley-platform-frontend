import { BrandName } from "@/components/brand/BrandName";

// Marca centrada de las pantallas sin menú (ingreso, alta, aceptación). Una sola pieza para todas, así el logo no cambia de lugar.
// Es el h1 de la página cuando la pantalla no tiene un título propio; si lo tiene (`asHeading` en false), el título es el h1 y la marca un párrafo.
export function BrandHeader({ tagline, asHeading = false }: { tagline?: string; asHeading?: boolean }) {
  const name = <BrandName title className="text-display-md" />;
  return (
    <div className="text-center mb-8">
      <img src="/logo.svg" alt="" className="h-12 w-12 mx-auto mb-4" />
      {asHeading ? <h1>{name}</h1> : <p>{name}</p>}
      {tagline && <p className="mt-2 text-base text-text-secondary">{tagline}</p>}
    </div>
  );
}
