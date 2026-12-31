import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, DollarSign, Hash, Percent, Plus, Search as SearchIcon } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { EmptyState } from "@/components/EmptyState";
import { TablePagination } from "@/components/admin/TablePagination";
import { Button } from "@/components/ds";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type MetricDef, type RawField, type InputsMap } from "@/lib/metrics";
import { missingInputsFor } from "@/lib/metricInputs";
import { resolveMetricSources } from "@/lib/metricLineage";
import { cn } from "@/lib/utils";

function valueTypeIcon(valueType: MetricDef["value_type"]) {
  if (valueType === "money") return DollarSign;
  if (valueType === "percentage") return Percent;
  return Hash;
}

type Props = {
  metrics: MetricDef[];
  categories: { id: string; label: string }[];
  // Para resolver el origen real de una calculada (resolveMetricSources) y
  // saber qué datos de carga necesita.
  allMetrics: MetricDef[];
  rawFields: RawField[];
  // entries[metric_id][período] = valor — de qué métricas de carga ya hay algún dato.
  // Sin esto el estado se calcula como si nada estuviera cargado.
  entries?: Record<string, Record<string, number>>;
  onSelect: (m: MetricDef) => void;
  onCreateNew: () => void;
  /** Solo quien administra la startup puede agregar métricas (lo exige el servidor). */
  canCreate?: boolean;
};

const PAGE_SIZE = 20;

type Status = "con_dato" | "falta_cargar";
const STATUS_LABEL: Record<Status, string> = { con_dato: "Con dato", falta_cargar: "Falta cargar" };

// "Todas las métricas": buscar por nombre o categoría y abrir una. El estado
// (con dato / falta cargar) es lo que importa para el founder; el tipo, el
// origen técnico y las fuentes viven en el detalle de cada métrica (D49).
export function MetricsManager({ metrics, categories, allMetrics, rawFields, entries = {}, onSelect, onCreateNew, canCreate = true }: Props) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [showNoData, setShowNoData] = useState(false);

  // Lo que ya está cargado, por input_key (alcanza con algún período).
  const loadedInputs = useMemo<InputsMap>(() => {
    const out: InputsMap = {};
    for (const m of allMetrics) {
      if (m.metric_type === "input" && m.input_key && Object.keys(entries[m.id] ?? {}).length > 0) out[m.input_key] = 1;
    }
    return out;
  }, [allMetrics, entries]);

  const classified = useMemo(() => {
    const status = new Map<string, Status>();
    const noData = new Set<string>();
    for (const m of metrics) {
      if (m.metric_type === "input") {
        status.set(m.id, loadedInputs[m.input_key ?? ""] !== undefined ? "con_dato" : "falta_cargar");
        continue;
      }
      // Calculada sin fuente conectada y sin ninguna métrica de carga detrás: no hay con qué calcularla.
      const needsInputs = missingInputsFor(m, allMetrics, {}).length > 0;
      if (!needsInputs && resolveMetricSources(m, allMetrics, rawFields).length === 0) {
        noData.add(m.id);
        continue;
      }
      status.set(m.id, missingInputsFor(m, allMetrics, loadedInputs).length > 0 ? "falta_cargar" : "con_dato");
    }
    return { status, noData };
  }, [metrics, allMetrics, rawFields, loadedInputs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return metrics.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q) && !(m.input_key ?? "").toLowerCase().includes(q)) return false;
      if (categoryFilter !== "all" && m.category !== categoryFilter) return false;
      return true;
    });
  }, [metrics, search, categoryFilter]);

  const mainRows = filtered.filter((m) => !classified.noData.has(m.id));
  const noDataRows = filtered.filter((m) => classified.noData.has(m.id));

  const totalPages = Math.max(1, Math.ceil(mainRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = mainRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const categoryLabel = (id: string) => categories.find((c) => c.id === id)?.label ?? id;

  const columns: DataTableColumn<MetricDef>[] = [
    {
      header: "Nombre",
      cell: (m) => {
        const Icon = valueTypeIcon(m.value_type);
        const manual = m.metric_type === "input" && (!m.source || m.source === "manual_form");
        return (
          <span className="flex items-start gap-2 min-w-0">
            <Icon size={14} strokeWidth={1.5} className="text-text-secondary shrink-0 mt-1" />
            <span className="min-w-0">
              <span className="block truncate" title={m.name}>{m.name}</span>
              {manual && <span className="block text-xs text-text-secondary">Se carga a mano</span>}
            </span>
          </span>
        );
      },
    },
    {
      header: "Estado",
      cell: (m) => {
        const s = classified.status.get(m.id);
        if (!s) return <span className="text-text-secondary">Sin datos</span>;
        return <span className={cn(s === "falta_cargar" ? "text-text font-medium" : "text-text-secondary")}>{STATUS_LABEL[s]}</span>;
      },
    },
    { header: "Categoría", cell: (m) => <span className="text-text-secondary">{categoryLabel(m.category)}</span> },
    { header: "Unidad", cell: (m) => <span className="text-text-secondary">{m.unit || "Sin dato"}</span> },
  ];

  // Tarjetas para pantallas chicas: nombre y estado, objetivo de 44 px.
  const cards = (rows: MetricDef[], label: string) => (
    <ul className="sm:hidden space-y-2" aria-label={label}>
      {rows.map((m) => {
        const s = classified.status.get(m.id);
        return (
          <li key={m.id}>
            <button
              type="button"
              onClick={() => onSelect(m)}
              className="flex w-full min-h-btn-md hit-target items-center justify-between gap-3 rounded-btn border border-border bg-surface-card px-4 py-3 text-left hover:bg-surface-sidebar focus-visible:outline-none focus-visible:shadow-focus"
            >
              <span className="min-w-0">
                <span className="block text-base font-medium break-words">{m.name}</span>
                <span className="block text-xs text-text-secondary">{categoryLabel(m.category)}</span>
              </span>
              <span className={cn("shrink-0 text-xs", s === "falta_cargar" ? "text-text font-medium" : "text-text-secondary")}>
                {s ? STATUS_LABEL[s] : "Sin datos"}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  const emptyState =
    metrics.length === 0 ? (
      <EmptyState
        bordered={false}
        title="Aquí verás todas tus métricas"
        description={
          canCreate
            ? "Desde aquí sabes cuáles tienen dato y cuáles faltan. Todavía no hay ninguna."
            : "Desde aquí se sabe cuáles tienen dato y cuáles faltan. Aparecen cuando quien administra tu startup agregue una."
        }
        action={canCreate ? { label: "Agregar métrica", onClick: onCreateNew } : undefined}
      />
    ) : (
      <EmptyState
        bordered={false}
        icon={SearchIcon}
        title="Ninguna métrica coincide con la búsqueda o la categoría."
        description="Tus métricas siguen ahí. Quita los filtros para verlas."
        action={{
          label: "Limpiar filtros",
          onClick: () => {
            setSearch("");
            setCategoryFilter("all");
          },
        }}
      />
    );

  return (
    <div>
      <DataTableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar métrica…"
        filters={
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="control-h w-full sm:w-field-md" aria-label="Categoría">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las categorías</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
        actions={
          canCreate && metrics.length > 0 ? (
            <Button variant="secondary" onClick={onCreateNew}>
              <Plus size={14} /> Agregar métrica
            </Button>
          ) : undefined
        }
      />

      {mainRows.length === 0 && noDataRows.length === 0 ? (
        emptyState
      ) : (
        <>
          {mainRows.length > 0 && (
            <>
              {cards(pageRows, "Métricas en tarjetas")}
              <div className="hidden sm:block">
                <DataTable columns={columns} rows={pageRows} rowKey={(m) => m.id} onRowClick={onSelect} emptyLabel={emptyState} />
              </div>
              <TablePagination page={currentPage} totalPages={totalPages} totalCount={mainRows.length} onPageChange={setPage} />
            </>
          )}

          {noDataRows.length > 0 && (
            <section className="mt-6">
              <button
                type="button"
                onClick={() => setShowNoData((v) => !v)}
                aria-expanded={showNoData}
                className="flex min-h-btn-md hit-target items-center gap-2 text-base text-text-secondary hover:text-text focus-visible:outline-none focus-visible:shadow-focus rounded-btn"
              >
                {showNoData ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
                Sin datos ({noDataRows.length})
              </button>
              {showNoData && (
                <div className="mt-2">
                  <p className="text-xs text-text-secondary mb-2">
                    Todavía no tienen datos para calcularse. Su valor aparece cuando se carguen los datos que usan.
                  </p>
                  {cards(noDataRows, "Métricas sin datos")}
                  <div className="hidden sm:block">
                    <DataTable columns={columns} rows={noDataRows} rowKey={(m) => m.id} onRowClick={onSelect} emptyLabel="" />
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
