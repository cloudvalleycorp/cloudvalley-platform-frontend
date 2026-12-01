import { IconButton } from "@/components/ds";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function TablePagination({
  page,
  totalPages,
  totalCount,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalCount: number;
  onPageChange: (page: number) => void;
}) {
  if (totalCount === 0) return null;
  return (
    <div className="flex items-center justify-between mt-4 text-xs text-text-secondary">
      <span>
        {totalCount} {totalCount === 1 ? "resultado" : "resultados"}
        {totalPages > 1 && ` · Página ${page} de ${totalPages}`}
      </span>
      {totalPages > 1 && (
        <div className="flex items-center gap-3">
          <IconButton
            variant="ghost"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            label="Página anterior"
            icon={<ChevronLeft aria-hidden="true" />}
          />
          <IconButton
            variant="ghost"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            label="Página siguiente"
            icon={<ChevronRight aria-hidden="true" />}
          />
        </div>
      )}
    </div>
  );
}
