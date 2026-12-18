import { useQuery } from "@tanstack/react-query";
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

/** Data Room portfolio-wide (nuevo, /data-room) — company_ids/segment_id u omitido = todas las conectadas. Modo distinto y paginado, no confundir con useSharedDocuments (una sola empresa, sin paginar). */
export function usePortfolioDocuments(opts: {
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
  const key = JSON.stringify({ companyIds: opts.companyIds, segmentId: opts.segmentId, category: opts.category, page: opts.page, pageSize: opts.pageSize, q, sort });
  const { data = EMPTY_PORTFOLIO, isLoading: loading, error, refetch } = useQuery({
    queryKey: ["portfolio-documents", key],
    queryFn: () =>
      fetchPortfolioDocuments(opts.companyIds, opts.segmentId, opts.category, opts.page ?? 1, opts.pageSize ?? 50, q, sort),
    enabled: opts.enabled ?? true,
    retry: retryUnlessClientError,
    ...SIGNED_URL_QUERY_OPTIONS,
  });
  return { ...data, loading, isError: !!error, errorStatus: errorStatus(error), retry: () => refetch() };
}
