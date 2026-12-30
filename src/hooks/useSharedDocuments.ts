import { useQuery, useQueryClient } from "@tanstack/react-query";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { LIST_SHARED_DOCUMENTS_URL, SIGNED_URL_QUERY_OPTIONS, type DataRoomDocument } from "@/lib/dataRoom";

type Result = { documents: DataRoomDocument[]; forbidden: boolean };

// list-shared-documents llama a su fecha "uploaded_at", no "created_at" como
// list-documents (confirmado por backend 2026-09-04, no son el mismo shape)
// — se normaliza acá, una sola vez, para que DataRoomDocument sea el único
// tipo que el resto del código (DocumentRow.tsx, InvestorDataRoom.tsx)
// necesita conocer.
function normalizeSharedDocument(raw: unknown): DataRoomDocument {
  const document = raw as DataRoomDocument & { uploaded_at?: string };
  return { ...document, created_at: document.uploaded_at ?? document.created_at };
}

async function fetchSharedDocuments(companyId: string): Promise<Result> {
  const res = await fetch(`${LIST_SHARED_DOCUMENTS_URL}?company_id=${encodeURIComponent(companyId)}`, {
    credentials: "include",
  });
  if (res.status === 403) return { documents: [], forbidden: true };
  assertOk(res);
  const data = await res.json();
  const documents = Array.isArray(data?.documents) ? data.documents : [];
  return { documents: documents.map(normalizeSharedDocument), forbidden: false };
}

/** Lado inversor: solo los documentos que la startup marcó como visibles, validado server-side (nunca is_public filtrado en el cliente). */
export function useSharedDocuments(companyId: string | null) {
  const { data, isLoading: loading, error, refetch } = useQuery({
    queryKey: ["shared-documents", companyId],
    queryFn: () => fetchSharedDocuments(companyId!),
    enabled: !!companyId,
    retry: retryUnlessClientError,
    ...SIGNED_URL_QUERY_OPTIONS,
  });
  return {
    documents: data?.documents ?? [],
    loading,
    forbidden: data?.forbidden ?? false,
    isError: !!error,
    errorStatus: errorStatus(error),
    retry: () => refetch(),
  };
}

/** Orden del servidor de list-shared-documents (D179). El primero es el de siempre: no se envía. */
export const SHARED_DOCUMENT_SORTS = ["created_at_asc", "created_at_desc", "name_asc", "name_desc"] as const;
export type SharedDocumentSort = (typeof SHARED_DOCUMENT_SORTS)[number];
export const DEFAULT_SHARED_DOCUMENT_SORT: SharedDocumentSort = "created_at_asc";
/** Tope de `q` en el servidor: más de esto devuelve 400. */
export const SHARED_DOCUMENT_SEARCH_MAX = 100;

type PortfolioResult = { documents: DataRoomDocument[]; total: number; page: number; page_size: number };
const EMPTY_PORTFOLIO: PortfolioResult = { documents: [], total: 0, page: 1, page_size: 50 };

async function fetchPortfolioDocuments(
  companyIds: string[] | undefined,
  segmentId: string | undefined,
  category: string | undefined,
  page: number,
  pageSize: number,
  q: string,
  sort: SharedDocumentSort
): Promise<PortfolioResult> {
  const query = new URLSearchParams();
  if (companyIds && companyIds.length > 0) query.set("company_ids", companyIds.join(","));
  if (segmentId) query.set("segment_id", segmentId);
  if (category) query.set("category", category);
  if (q) query.set("q", q);
  if (sort !== DEFAULT_SHARED_DOCUMENT_SORT) query.set("sort", sort);
  query.set("page", String(page));
  query.set("page_size", String(pageSize));
  const res = await fetch(`${LIST_SHARED_DOCUMENTS_URL}?${query.toString()}`, { credentials: "include" });
  // Modo portfolio-wide nunca da 403 (empresas sin conexión simplemente no
  // aparecen) — a diferencia del modo legacy de una sola company_id.
  assertOk(res);
  const data = await res.json();
  const documents = Array.isArray(data?.documents) ? data.documents : [];
  return {
    documents: documents.map(normalizeSharedDocument),
    total: typeof data?.total === "number" ? data.total : 0,
    page: typeof data?.page === "number" ? data.page : page,
    page_size: typeof data?.page_size === "number" ? data.page_size : pageSize,
  };
}

const ALL_PAGES_SIZE = 200; // tope del servidor (MAX_PAGE_SIZE)
const ALL_PAGES_LIMIT = 50; // corta un bucle por un total inconsistente

/** Pide todas las páginas del filtro y las junta: el árbol de carpetas de una startup no puede salir de una página parcial. */
async function fetchAllPortfolioDocuments(
  companyIds: string[] | undefined,
  segmentId: string | undefined,
  category: string | undefined,
  q: string,
  sort: SharedDocumentSort
): Promise<PortfolioResult> {
  const first = await fetchPortfolioDocuments(companyIds, segmentId, category, 1, ALL_PAGES_SIZE, q, sort);
  // Un documento puede repetirse entre páginas si el orden del servidor cambia mientras se pide: se deduplica por id.
  const byId = new Map<string, DataRoomDocument>();
  for (const d of first.documents) byId.set(d.id, d);
  for (let page = 2; byId.size < first.total && page <= ALL_PAGES_LIMIT; page++) {
    const next = await fetchPortfolioDocuments(companyIds, segmentId, category, page, ALL_PAGES_SIZE, q, sort);
    if (next.documents.length === 0) break;
    for (const d of next.documents) byId.set(d.id, d);
  }
  const documents = Array.from(byId.values());
  return { documents, total: first.total, page: 1, page_size: ALL_PAGES_SIZE };
}

/**
 * Data Room portfolio-wide (nuevo, /data-room) — company_ids/segment_id u omitido = todas las conectadas. Modo distinto y paginado, no confundir con useSharedDocuments (una sola empresa, sin paginar).
 * Al cambiar solo de página se conserva la lista anterior hasta que llega la nueva (isPlaceholderData); si cambia cualquier otro
 * parámetro (startup, segmento, búsqueda, orden) no se conserva: sería la lista de otra consulta.
 */
export function usePortfolioDocuments(opts: {
  /** true = trae todas las páginas (para la vista de carpetas de una startup, que no puede armarse con una página parcial). */
  loadAll?: boolean;
  companyIds?: string[];
  segmentId?: string;
  category?: string;
  page?: number;
  pageSize?: number;
  /** Texto de búsqueda (el servidor filtra antes de paginar). Vacío = sin filtro. */
  q?: string;
  sort?: SharedDocumentSort;
  /** false = no consulta (p. ej. una sección que hoy no se muestra). */
  enabled?: boolean;
}) {
  const q = (opts.q ?? "").trim();
  const sort = opts.sort ?? DEFAULT_SHARED_DOCUMENT_SORT;
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 50;
  // La clave separa el filtro (todo menos la página) de la página: así se sabe si la consulta anterior es "la misma, otra página".
  const loadAll = opts.loadAll ?? false;
  const filterKey = JSON.stringify({ loadAll, companyIds: opts.companyIds, segmentId: opts.segmentId, category: opts.category, pageSize, q, sort });
  const client = useQueryClient();
  const queryKey = ["portfolio-documents", filterKey, page];
  const { data = EMPTY_PORTFOLIO, isLoading: loading, isFetching, isPlaceholderData, error, refetch } = useQuery({
    queryKey,
    queryFn: () =>
      loadAll
        ? fetchAllPortfolioDocuments(opts.companyIds, opts.segmentId, opts.category, q, sort)
        : fetchPortfolioDocuments(opts.companyIds, opts.segmentId, opts.category, page, pageSize, q, sort),
    // Si ESTA página ya falló y se vuelve a pedir, la consulta pasa a "pending": sin esta guarda se mostraría la lista de otra página
    // (la anterior, mismo filtro) como si fuera la pedida mientras dura el reintento.
    placeholderData: (previous, previousQuery) => {
      const own = client.getQueryState(queryKey);
      if (own && own.errorUpdatedAt > 0 && own.dataUpdatedAt === 0) return undefined;
      return previousQuery?.queryKey[1] === filterKey ? previous : undefined;
    },
    enabled: opts.enabled ?? true,
    retry: retryUnlessClientError,
    ...SIGNED_URL_QUERY_OPTIONS,
  });
  return { ...data, loading, isFetching, isPlaceholderData, isError: !!error, errorStatus: errorStatus(error), retry: () => refetch() };
}
