import { UPSERT_FINANCIAL_METRIC_DEFINITION_URL } from "@/lib/financialReports";
import type { MetricDef, ValueType } from "@/lib/metrics";
import { slugMetricId } from "@/lib/workbookDecisions";

// Métrica de carga manual creada desde el flujo de conexión de planilla: así una
// fila de tu archivo siempre tiene dónde cargarse, sin salir de la pantalla.

// metricId y category vienen del backend cuando sugiere un KPI concreto; sin ellos se genera uno a partir del nombre.
export type NewMetricInput = {
  name: string;
  valueType: ValueType;
  unit?: string;
  metricId?: string;
  category?: string;
  // El founder ya vio que existe una métrica parecida y quiere crear una nueva igual.
  confirmDuplicate?: boolean;
};

// Lo que el backend sugiere crear (KPI faltante o KPI que no recibe valores).
export type MetricPreset = { metricId?: string; category?: string; unit?: string; valueType?: ValueType };

export function presetValueType(t: string | undefined): ValueType | undefined {
  return (NEW_METRIC_VALUE_TYPES as readonly string[]).includes(t ?? "") ? (t as ValueType) : undefined;
}

// Solo los tipos que una fila de planilla puede traer como número.
export const NEW_METRIC_VALUE_TYPES = ["money", "count", "percentage"] as const satisfies readonly ValueType[];

export const VALUE_TYPE_LABELS: Record<(typeof NEW_METRIC_VALUE_TYPES)[number], string> = {
  money: "Dinero",
  count: "Cantidad",
  percentage: "Porcentaje",
};

export function defaultUnitFor(valueType: ValueType): string {
  if (valueType === "money") return "USD";
  if (valueType === "percentage") return "%";
  return "";
}

// Id único: si "ingresos" ya existe queda "ingresos_2", igual que el editor de métricas.
export function uniqueMetricId(name: string, existingIds: ReadonlySet<string>): string {
  const base = slugMetricId(name);
  let id = base;
  let n = 2;
  while (existingIds.has(id)) id = `${base}_${n++}`;
  return id;
}

export function validateNewMetric(input: NewMetricInput): string | null {
  if (!input.name.trim()) return "Escribe un nombre para la métrica.";
  if (input.name.trim().length > 80) return "El nombre es muy largo. Usa hasta 80 caracteres.";
  return null;
}

export function buildNewMetricBody(companyId: string, input: NewMetricInput, existingIds: ReadonlySet<string>, nextOrder: number) {
  // Un id sugerido por el backend se respeta tal cual: el KPI correcto tiene que llamarse así.
  const id = input.metricId ?? uniqueMetricId(input.name, existingIds);
  const unit = (input.unit ?? defaultUnitFor(input.valueType)).trim();
  return {
    id,
    body: {
      company_id: companyId,
      metric_id: id,
      name: input.name.trim(),
      category: input.category?.trim() || "general",
      metric_type: "input",
      input_key: id,
      unit: unit || null,
      value_type: input.valueType,
      display_order: nextOrder,
      ...(input.confirmDuplicate ? { confirm_duplicate: true } : {}),
    },
  };
}

// Una métrica parecida que ya existe: el backend la nombra y deja elegir entre usarla o crear una nueva igual.
export type DuplicateMetric = { metricId: string; name: string | null };

export class CreateMetricError extends Error {
  status: number;
  duplicate?: DuplicateMetric;
  constructor(status: number, message: string, duplicate?: DuplicateMetric) {
    super(message);
    this.name = "CreateMetricError";
    this.status = status;
    this.duplicate = duplicate;
  }
}

// Devuelve la métrica lista para usarse en el selector, sin esperar a recargar el catálogo.
export async function createInputMetric(companyId: string, input: NewMetricInput, existing: MetricDef[]): Promise<MetricDef> {
  const invalid = validateNewMetric(input);
  if (invalid) throw new CreateMetricError(400, invalid);
  const nextOrder = Math.max(0, ...existing.map((m) => m.order_index ?? 0)) + 1;
  const { id, body } = buildNewMetricBody(companyId, input, new Set(existing.map((m) => m.id)), nextOrder);
  let res: Response;
  try {
    res = await fetch(UPSERT_FINANCIAL_METRIC_DEFINITION_URL, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new CreateMetricError(0, "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo.");
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as
      | { error?: unknown; message?: unknown; existing_metric_id?: unknown; existing_name?: unknown }
      | null;
    // El backend manda { error: código, message: español llano }: se muestra siempre `message`.
    const message = typeof data?.message === "string" && data.message ? data.message : null;
    if (res.status === 409 && data?.error === "duplicate_metric" && typeof data.existing_metric_id === "string") {
      throw new CreateMetricError(
        409,
        message ?? "Ya existe una métrica que representa lo mismo. Úsala, o confirma que quieres crear una nueva igual.",
        { metricId: data.existing_metric_id, name: typeof data.existing_name === "string" ? data.existing_name : null }
      );
    }
    if (res.status === 403) throw new CreateMetricError(403, "Solo el dueño de la startup puede crear métricas.");
    throw new CreateMetricError(res.status, message ?? "No pudimos crear la métrica. Prueba de nuevo.");
  }
  return {
    id,
    name: body.name,
    category: body.category,
    metric_type: "input",
    input_key: id,
    value_type: input.valueType,
    unit: body.unit,
    order_index: nextOrder,
  } as unknown as MetricDef;
}
