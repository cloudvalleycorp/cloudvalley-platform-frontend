// Listas cerradas para el perfil de la startup: así dos personas no escriben "Fintech", "fintech" y "finanzas tech" para lo mismo
// y los fondos pueden filtrar y comparar. Siguen las categorías del directorio de Y Combinator (industrias y sus subindustrias),
// en español. OJO: se armaron de memoria; falta confirmarlas contra los filtros de https://www.ycombinator.com/companies.
// Industria y vertical se guardan con el texto de la lista; el modelo de negocio, con el mismo id que el onboarding.

export const INDUSTRIES = [
  "B2B (software y servicios para empresas)",
  "Consumer",
  "Educación",
  "Fintech",
  "Salud",
  "Industriales",
  "Inmobiliario y construcción",
  "Gobierno",
] as const;

export const VERTICALS = [
  // Fintech
  "Pagos",
  "Banca y bolsa",
  "Crédito y préstamos",
  "Seguros",
  "Gestión de activos",
  "Finanzas del consumidor",
  // Salud
  "Biotecnología",
  "Dispositivos médicos",
  "Servicios de salud",
  "TI de salud",
  "Descubrimiento de fármacos",
  "Diagnóstico",
  // B2B
  "Infraestructura y herramientas para desarrolladores",
  "Ciberseguridad",
  "Ventas",
  "Marketing",
  "Recursos humanos y reclutamiento",
  "Legal",
  "Operaciones",
  "Productividad",
  "Finanzas y contabilidad",
  "Ingeniería, producto y diseño",
  "Cadena de suministro y logística",
  "Retail y e-commerce",
  "Inteligencia artificial y datos",
  // Industriales
  "Agricultura",
  "Energía",
  "Clima",
  "Manufactura y robótica",
  "Aeroespacial",
  "Automotriz",
  "Químicos y materiales",
  // Consumer
  "Juegos",
  "Medios y contenido",
  "Alimentos y bebidas",
  "Moda y ropa",
  "Viajes",
  "Redes sociales",
  "Salud y bienestar",
  "Hogar y consumo personal",
  "Electrónica de consumo",
  "Transporte y movilidad",
  // Otros
  "Educación",
  "Construcción",
  "Inmuebles y gestión de propiedades",
  "Gobierno",
  "Otro",
] as const;

export const BUSINESS_MODELS = [
  { value: "saas", label: "SaaS" },
  { value: "marketplace", label: "Marketplace" },
  { value: "ecommerce", label: "E-commerce" },
  { value: "b2b_services", label: "B2B Services" },
  { value: "consumer", label: "Consumer" },
  { value: "other", label: "Otro" },
] as const;

// Única función para mostrar el modelo de negocio: todos los roles ven la misma etiqueta del catálogo.
// Un valor fuera del catálogo se muestra tal cual, sin guiones bajos y sin forzar mayúsculas.
// La búsqueda en el catálogo ignora mayúsculas y espacios de los bordes ('Saas' o ' saas ' son 'saas').
export const businessModelLabel = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const key = value.trim().toLowerCase();
  return BUSINESS_MODELS.find((m) => m.value === key)?.label ?? value.replace(/_/g, " ");
};
