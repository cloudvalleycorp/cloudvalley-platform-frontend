/** Peso y orden del pilar: el servidor pide peso numérico >= 0 y orden entero (upsert-roadmap-pillar). El orden no negativo es criterio de AUD-104. */
export function validatePillarNumbers(draft: { weight: string; order_index: string }): { weight?: string; order_index?: string } {
  const errors: { weight?: string; order_index?: string } = {};
  const weightText = draft.weight.trim();
  const weight = Number(weightText);
  if (weightText === "") errors.weight = "Escribe el peso del pilar.";
  else if (!Number.isFinite(weight)) errors.weight = "El peso debe ser un número.";
  else if (weight < 0) errors.weight = "El peso no puede ser negativo.";
  const orderText = draft.order_index.trim();
  const order = Number(orderText);
  if (orderText === "") errors.order_index = "Escribe la posición del pilar.";
  else if (!Number.isInteger(order)) errors.order_index = "El orden debe ser un número entero.";
  else if (order < 0) errors.order_index = "El orden no puede ser negativo.";
  return errors;
}
