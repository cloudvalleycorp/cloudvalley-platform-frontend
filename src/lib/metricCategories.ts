// Nombre visible de una categoría de métricas. El id no cambia (va en la URL y en los datos).
const CATEGORY_LABELS: Record<string, string> = {
  revenue: "Ingresos",
  cash_efficiency: "Caja y eficiencia",
  team: "Equipo",
  acquisition: "Adquisición",
  retention: "Retención",
};

// Una categoría propia se muestra con su nombre, con mayúscula inicial.
export function labelForCategory(cat: string): string {
  return CATEGORY_LABELS[cat] ?? cat.charAt(0).toUpperCase() + cat.slice(1).replace(/_/g, " ");
}
