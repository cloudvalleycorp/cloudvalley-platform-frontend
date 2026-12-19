/** Cantidad de páginas para un total y un tamaño de página. Con total 0 (o tamaño inválido) es 0. Lo usa Pagination (src/components/ds). */
export function pageCount(total: number, pageSize: number): number {
  if (total <= 0 || pageSize <= 0) return 0;
  return Math.ceil(total / pageSize);
}

/** Lleva una página pedida (por ejemplo, de ?page= en la URL, el mismo nombre que el backend: page y page_size) al rango 1..pages. Con 0 páginas devuelve 1. */
export function clampPage(page: number, pages: number): number {
  const n = Math.trunc(page);
  if (!Number.isFinite(n) || n < 1) return 1;
  return pages > 0 ? Math.min(n, pages) : 1;
}
