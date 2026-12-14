import { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CheckboxBox } from "@/components/ds";

export type DataTableColumn<T> = {
  header: ReactNode;
  onHeaderClick?: () => void;
  align?: "left" | "right";
  cellClassName?: string;
  /** Para que el encabezado use el mismo padding horizontal que la celda cuando ésta lo cambia (cellClassName). */
  headerClassName?: string;
  cell: (row: T) => ReactNode;
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyLabel,
  onRowClick,
  className,
  selectable = false,
  selectedKeys,
  onSelectionChange,
  centerCells = false,
}: {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyLabel: ReactNode;
  onRowClick?: (row: T) => void;
  className?: string;
  /** Suma una columna de checkbox a la izquierda (selección para acciones en
   * bloque) — aditivo, no afecta a ningún uso existente que no lo pase. */
  selectable?: boolean;
  selectedKeys?: Set<string>;
  onSelectionChange?: (keys: Set<string>) => void;
  /** Centra en vertical todas las celdas (también la de selección): el texto queda a la altura de los botones de la fila. */
  centerCells?: boolean;
}) {
  const allSelected = selectable && rows.length > 0 && rows.every((r) => selectedKeys?.has(rowKey(r)));
  const toggleAll = () => {
    if (!onSelectionChange) return;
    onSelectionChange(allSelected ? new Set() : new Set(rows.map(rowKey)));
  };
  const toggleRow = (key: string) => {
    if (!onSelectionChange) return;
    const next = new Set(selectedKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectionChange(next);
  };

  return (
    <div className={cn("border border-border rounded-btn bg-surface-card overflow-x-auto", className)}>
      <table className="w-full text-base">
        <thead>
          <tr className="text-xs text-text-secondary border-b border-border">
            {selectable && (
              <th className="px-5 py-3 w-btn-lg">
                <CheckboxBox
                  checked={allSelected}
                  onCheckedChange={toggleAll}
                  aria-label={allSelected ? "Deseleccionar todo" : "Seleccionar todo"}
                />
              </th>
            )}
            {columns.map((col, i) => (
              <th
                key={i}
                onClick={col.onHeaderClick}
                tabIndex={col.onHeaderClick ? 0 : undefined}
                role={col.onHeaderClick ? "button" : undefined}
                onKeyDown={
                  col.onHeaderClick
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          col.onHeaderClick!();
                        }
                      }
                    : undefined
                }
                className={cn(
                  "font-normal px-5 py-3",
                  col.align === "right" ? "text-right" : "text-left",
                  col.onHeaderClick && "cursor-pointer",
                  col.headerClassName,
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className={cn(
                "border-b border-border last:border-0 hover:bg-surface-sidebar transition-all align-top",
                onRowClick && "cursor-pointer",
              )}
              onClick={() => onRowClick?.(row)}
              tabIndex={onRowClick ? 0 : undefined}
              role={onRowClick ? "button" : undefined}
              onKeyDown={
                onRowClick
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onRowClick(row);
                      }
                    }
                  : undefined
              }
            >
              {selectable && (
                <td className={cn("px-5 py-4", centerCells && "align-middle")} onClick={(e) => e.stopPropagation()}>
                  <CheckboxBox
                    checked={!!selectedKeys?.has(rowKey(row))}
                    onCheckedChange={() => toggleRow(rowKey(row))}
                    aria-label="Seleccionar fila"
                  />
                </td>
              )}
              {columns.map((col, i) => (
                <td
                  key={i}
                  className={cn("px-5 py-4", centerCells && "align-middle", col.align === "right" && "text-right", col.cellClassName)}
                >
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length + (selectable ? 1 : 0)} className="p-0">
                {typeof emptyLabel === "string" ? (
                  <div className="py-12 text-center text-text-secondary">{emptyLabel}</div>
                ) : (
                  emptyLabel
                )}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
