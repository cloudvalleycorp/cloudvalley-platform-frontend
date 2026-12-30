import { toast } from "sonner";
import { openExternalUrl } from "@/lib/safeUrl";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { NoStartupsEmpty } from "@/components/investor/NoStartupsEmpty";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LoadingState } from "@/components/LoadingState";
import { Button, Card, CardMessage, Pagination, SearchField, SelectField } from "@/components/ds";
import { cn } from "@/lib/utils";
import styles from "@/components/dataRoom/dataRoom.module.css";
import { AddRoadmapTaskDialog } from "@/components/roadmap/AddRoadmapTaskDialog";
import { SegmentFilterSelect } from "@/components/investor/SegmentFilterSelect";
import { DataRoomBreadcrumbTrail } from "@/components/dataRoom/DataRoomBreadcrumbTrail";
import { FolderRow } from "@/components/dataRoom/FolderRow";
import { DocumentRow } from "@/components/dataRoom/DocumentRow";
import {
  usePortfolioDocuments,
  DEFAULT_SHARED_DOCUMENT_SORT,
  SHARED_DOCUMENT_SEARCH_MAX,
  type SharedDocumentSort,
} from "@/hooks/useSharedDocuments";
import { useUrlPatch } from "@/hooks/useUrlState";
import { useDocumentViewTracking } from "@/hooks/useDocumentViewTracking";
import { useSegmentFilter } from "@/hooks/useSegmentFilter";
import { clampPage, pageCount } from "@/lib/pagination";
import { groupSharedDocuments, type DataRoomDocument, type DataRoomFolder } from "@/lib/dataRoom";
import { buildDataRoomTree, pathTo, findNode, ROOT_LEGACY_ID, type DataRoomTreeNode } from "@/lib/dataRoomTree";
import { FolderOpen, Folder, ChevronDown, ChevronRight, Plus } from "lucide-react";

// Vista portfolio-wide (nueva) — el tab "Data Room" del Company Workspace
// (InvestorCompany.tsx) muestra la misma lista de carpetas para una sola
// empresa, sin el selector. "Solicitar documento" reusa upsert-roadmap-task
// con requires_doc:true (AddRoadmapTaskDialog) — no es un endpoint nuevo,
// ver decisión en el documento de diseño (sección "No incluido en esta
// lista").
export default function InvestorDataRoom() {
  const { user, loading, role, fund_id, portfolio_company_ids, portfolio_company_names, email } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [reopen, setReopen] = useState(false);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return null;
  // Otro perfil (startup o admin) en una pantalla de fondo: se explica, no se muestra su correo ni se redirige en silencio.
  if (role && role !== "investor") return <WrongRoleScreen />;

  if (!fund_id) {
    if (!dismissed || reopen) {
      return (
        <AppLayout>
          <NoMembershipScreen role="investor" email={email} onDismiss={() => { setDismissed(true); setReopen(false); }} />
        </AppLayout>
      );
    }
    return (
      <AppLayout>
        <div className="page-container">
          <NoMembershipBanner role="investor" onOpen={() => setReopen(true)} />
          <EmptyState icon={FolderOpen} title="Todavía no hay nada para mostrar." description="Aquí vas a ver los documentos que tus startups comparten contigo. Se activa cuando tu cuenta se une a un fondo." />
        </div>
      </AppLayout>
    );
  }

  const companies = portfolio_company_ids.map((id, i) => ({ id, name: portfolio_company_names[i] ?? "Sin dato" }));
  return <InvestorDataRoomContent companies={companies} />;
}

// Documentos por página del Data Room global: el mismo page_size que el servidor usa por defecto.
const PAGE_SIZE = 50;
const PAGE_ERROR = "No pudimos cargar esta página. Prueba de nuevo.";

function InvestorDataRoomContent({ companies }: { companies: { id: string; name: string }[] }) {
  const [companyFilter, setCompanyFilter] = useState<string>("all");
  // La página vive en la URL (?page=, estado de vista con valor). Cambiar de página hace push (Atrás vuelve a la anterior);
  // cambiar cualquier filtro la borra en el mismo cambio (replace), así no se pide una página vieja con el filtro nuevo.
  const [urlParams] = useSearchParams();
  const patchUrl = useUrlPatch();
  const patchUrlRef = useRef(patchUrl);
  patchUrlRef.current = patchUrl;
  const rawPage = urlParams.get("page");
  const rawPageRef = useRef(rawPage);
  rawPageRef.current = rawPage;
  // La URL se actualiza en una transición del router y el filtro nuevo es un estado local inmediato: sin esta marca habría
  // un render con el filtro nuevo y la página vieja, y con él un pedido de más. Vale hasta que ?page= desaparece de la URL.
  const [urlPageStale, setUrlPageStale] = useState(false);
  useEffect(() => {
    if (rawPage === null) setUrlPageStale(false);
  }, [rawPage]);
  const resetPage = () => {
    if (rawPageRef.current !== null) setUrlPageStale(true);
    patchUrlRef.current({ page: null }, { replace: true });
  };
  const [openGroupKey, setOpenGroupKey] = useState<string | null>(null);
  const [requestingFor, setRequestingFor] = useState<{ id: string; name: string } | null>(null);
  const { trackOpen } = useDocumentViewTracking();
  const openDoc = (doc: DataRoomDocument) => {
    if (!doc.file_url) return;
    if (!openExternalUrl(doc.file_url)) {
      toast.error("No pudimos abrir el documento. Prueba de nuevo.");
      return;
    }
    trackOpen(doc.id);
  };

  const { segments, segmentsFailed, retrySegments, selectedSegmentId } = useSegmentFilter(companies);
  // Regla de UX confirmada en el mockup: angostar a una empresa puntual ya
  // determina el conjunto de documentos — combinarlo con un segmento no
  // hace nada o da cero resultados en silencio si esa empresa no está en
  // el segmento, lo cual lee como bug. Se deshabilita, no se ignora.
  const segmentDisabled = companyFilter !== "all";

  // Búsqueda y orden los resuelve el servidor (D179): el cliente ya no filtra sobre lo cargado. Solo en la vista de todas las
  // startups (la de una startup navega por carpetas). La búsqueda se envía tras una pausa al escribir.
  const [query, setQuery] = useState("");
  // Texto que ya se envía al servidor: se confirma 300 ms después de la última tecla y, en ese mismo manejador, se borra ?page=.
  const [appliedQuery, setAppliedQuery] = useState("");
  const appliedQueryRef = useRef("");
  const searchTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  const applyQuery = (value: string) => {
    if (value === appliedQueryRef.current) return;
    appliedQueryRef.current = value;
    setAppliedQuery(value);
    resetPage();
  };
  const onSearchChange = (value: string) => {
    setQuery(value);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => applyQuery(value.trim()), 300);
  };
  const clearSearch = () => {
    clearTimeout(searchTimer.current);
    setQuery("");
    applyQuery("");
    searchRef.current?.focus();
  };
  const [sort, setSort] = useState<SharedDocumentSort>(DEFAULT_SHARED_DOCUMENT_SORT);
  const searchRef = useRef<HTMLInputElement>(null);
  const allStartups = companyFilter === "all";
  const searching = allStartups && appliedQuery !== "";
  const sortChanged = allStartups && sort !== DEFAULT_SHARED_DOCUMENT_SORT;
  // Sin un valor numérico válido (o sin ?page=) es la página 1. El tope superior llega con el total del servidor (más abajo).
  const requestedPage = allStartups && !urlPageStale ? clampPage(Number(rawPage), Number.MAX_SAFE_INTEGER) : 1;

  const {
    documents,
    total,
    page: loadedPage,
    loading,
    isFetching,
    isPlaceholderData,
    isError: docsFailed,
    errorStatus: docsStatus,
    retry: retryDocs,
  } = usePortfolioDocuments({
    companyIds: allStartups ? undefined : [companyFilter],
    // Con una startup elegida se arma el árbol de carpetas: necesita todos sus documentos, no la primera página.
    loadAll: !allStartups,
    segmentId: segmentDisabled ? undefined : selectedSegmentId,
    q: allStartups ? appliedQuery : undefined,
    sort: allStartups ? sort : undefined,
    // Con una startup elegida se conserva la vista de carpetas de siempre: loadAll junta todas las páginas del servidor y esta página no se pagina.
    page: requestedPage,
    pageSize: PAGE_SIZE,
  });
  useUnauthorizedRedirect(docsStatus);

  // Última página cargada bien y el filtro con el que se pidió: si falla otra página del mismo filtro se conserva el total
  // para seguir mostrando la paginación con el error; si falla con otro filtro no se muestra una lista que no le corresponde.
  const filterSig = JSON.stringify([companyFilter, segmentDisabled ? null : selectedSegmentId ?? null, appliedQuery, sort]);
  const lastGood = useRef<{ sig: string; total: number } | null>(null);
  useEffect(() => {
    if (!loading && !docsFailed && !isPlaceholderData) lastGood.current = { sig: filterSig, total };
  }, [loading, docsFailed, isPlaceholderData, filterSig, total]);
  const pageFailed =
    allStartups && docsFailed && docsStatus !== 401 && lastGood.current?.sig === filterSig && pageCount(lastGood.current.total, PAGE_SIZE) > 1;
  // Página que falló (con su filtro). Al reintentar, TanStack Query vuelve a poner la consulta en "pending" y el error desaparece
  // por un momento: sin esta marca el botón Reintentar se desmontaba y se veía otra página. Se borra al cambiar de página o de
  // filtro y cuando la página pedida llega bien.
  const [failed, setFailed] = useState<{ page: number; sig: string } | null>(null);
  const failedHere = failed !== null && failed.page === requestedPage && failed.sig === filterSig;
  const retrying = failedHere && isFetching;
  // Se sigue mostrando el error de la página (sin lista de reemplazo) mientras falla o mientras se reintenta.
  const showFail = pageFailed || retrying;
  const shownTotal = showFail && lastGood.current ? lastGood.current.total : total;
  const pages = pageCount(shownTotal, PAGE_SIZE);
  const loaded = !loading && !docsFailed && !isPlaceholderData;
  const listTopRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pageFailed) setFailed({ page: requestedPage, sig: filterSig });
    else if (failed && !failedHere) setFailed(null);
    else if (failed && loaded && !isFetching) {
      // Reintento con éxito: el botón Reintentar ya no existe, así que el foco va al inicio de la lista (nunca a body).
      setFailed(null);
      listTopRef.current?.focus({ preventScroll: true });
    }
  }, [pageFailed, failed, failedHere, loaded, isFetching, requestedPage, filterSig]);
  // Una página de la URL más allá de la última: se acota y se reemplaza la URL cuando llega el total (sin entrada nueva en el historial).
  const outOfRange = allStartups && loaded && pages > 0 && requestedPage > pages;
  useEffect(() => {
    if (!allStartups || rawPage === null || !loaded) return;
    const target = clampPage(requestedPage, pages);
    if (String(target) !== rawPage) patchUrlRef.current({ page: target === 1 ? null : String(target) }, { replace: true });
  }, [allStartups, rawPage, loaded, requestedPage, pages]);

  const goToPage = (target: number) => {
    setUrlPageStale(false);
    patchUrl({ page: target <= 1 ? null : String(target) });
    // Solo desplaza: no mueve el foco, que se queda en Anterior o Siguiente.
    listTopRef.current?.scrollIntoView?.({ block: "start" });
  };
  const showPagination = allStartups && (showFail || (loaded && !outOfRange && documents.length > 0) || (!loading && !docsFailed && isPlaceholderData && documents.length > 0));
  const paginationBlock = allStartups ? (
    <div className="space-y-2">
      <Pagination
        page={showFail || !isPlaceholderData ? requestedPage : loadedPage}
        pageSize={PAGE_SIZE}
        total={shownTotal}
        onPageChange={goToPage}
        loading={retrying || (isFetching && isPlaceholderData)}
        error={showFail ? PAGE_ERROR : undefined}
        label="Paginación de documentos"
      />
      {showFail && (
        <Button
          variant="secondary"
          size="sm"
          aria-disabled={retrying || undefined}
          aria-busy={retrying || undefined}
          onClick={() => { if (!retrying) retryDocs(); }}
        >
          Reintentar
        </Button>
      )}
    </div>
  ) : null;

  // "Subidos recientemente": los 5 últimos según el servidor (no los últimos de la página cargada). Solo sin búsqueda ni orden elegido
  // y en la primera página: sobre la página 2 o más no tiene sentido (la lista de abajo ya no empieza por lo más nuevo ni por el principio).
  const showRecent = allStartups && !searching && !sortChanged && requestedPage === 1;
  const { documents: recent } = usePortfolioDocuments({
    segmentId: selectedSegmentId,
    sort: "created_at_desc",
    pageSize: 5,
    enabled: showRecent,
  });
  const groups = useMemo(() => groupSharedDocuments(documents, allStartups), [documents, allStartups]);

  // Explorador con breadcrumbs cuando hay UNA empresa puntual elegida (Fase
  // 5b) — con "Todas las empresas" se mantiene la lista plana de arriba tal
  // cual, sin árbol cross-company (limitación de v1 aceptada explícitamente).
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  useEffect(() => {
    setCurrentFolderId(null);
  }, [companyFilter]);
  const { tree: dataRoomTree, docsByFolderId } = useMemo(() => buildDataRoomTree(documents), [documents]);
  const currentFolderNode = currentFolderId && currentFolderId !== ROOT_LEGACY_ID ? findNode(dataRoomTree, currentFolderId) : null;
  const dataRoomChildFolders: DataRoomTreeNode[] =
    currentFolderId === null ? dataRoomTree : currentFolderId === ROOT_LEGACY_ID ? [] : currentFolderNode?.children ?? [];
  const dataRoomDocs = currentFolderId ? docsByFolderId.get(currentFolderId) ?? [] : [];
  const dataRoomBreadcrumbPath: DataRoomTreeNode[] =
    currentFolderId === ROOT_LEGACY_ID
      ? [{ id: ROOT_LEGACY_ID, name: "Sin categorizar", children: [] }]
      : pathTo(dataRoomTree, currentFolderId);
  const uncategorizedCount = docsByFolderId.get(ROOT_LEGACY_ID)?.length ?? 0;

  const selectedCompany = companyFilter === "all" ? null : companies.find((c) => c.id === companyFilter) ?? null;

  return (
    <AppLayout>
      <div className="page-container space-y-6">
        <PageHeader
          title="Data Room"
          subtitle={companies.length === 0 ? "Los documentos que tus startups conectadas comparten contigo." : `Los documentos que tus startups conectadas comparten contigo. ${companies.length} ${companies.length === 1 ? "startup conectada" : "startups conectadas"}.`}
        />

        {companies.length === 0 ? (
          <NoStartupsEmpty icon={FolderOpen} />
        ) : (
          <>
            <div className={cn(styles.toolbar, styles.filters)}>
              <SelectField label="Startup" className={styles.filterField} value={companyFilter} onChange={(e) => { setCompanyFilter(e.target.value); resetPage(); }}>
                <option value="all">Todas las startups</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </SelectField>
              <SegmentFilterSelect
                failed={segmentsFailed}
                onRetry={retrySegments}
                segments={segments}
                value={segmentDisabled ? undefined : selectedSegmentId}
                onChange={(id) => patchUrl({ segment: id ?? null, page: null }, { replace: true })}
              />
              {companyFilter === "all" && (
                <SearchField
                  ref={searchRef}
                  label="Buscar documento"
                  className={styles.filterField}
                  placeholder="Documento o startup"
                  value={query}
                  maxLength={SHARED_DOCUMENT_SEARCH_MAX}
                  onChange={(e) => onSearchChange(e.target.value)}
                />
              )}
              {companyFilter === "all" && (
                <SelectField label="Ordenar por" className={styles.filterField} value={sort} onChange={(e) => { setSort(e.target.value as SharedDocumentSort); resetPage(); }}>
                  <option value="created_at_asc">Más antiguos primero</option>
                  <option value="created_at_desc">Más recientes primero</option>
                  <option value="name_asc">Nombre A a Z</option>
                  <option value="name_desc">Nombre Z a A</option>
                </SelectField>
              )}
              {selectedCompany && (
                <Button variant="primary" onClick={() => setRequestingFor(selectedCompany)} icon={<Plus aria-hidden="true" />}>
                  Solicitar documento
                </Button>
              )}
            </div>
            {segmentDisabled && segments.length > 0 && (
              <p className={styles.help}>
                El filtro de segmento se desactiva al elegir una startup puntual.
              </p>
            )}

            {allStartups && !loading && !docsFailed && !outOfRange && total > 0 && (
              <p className={styles.help} role="status">
                {searching
                  ? `${total.toLocaleString("es-AR")} ${total === 1 ? "resultado" : "resultados"}`
                  : `${total.toLocaleString("es-AR")} ${total === 1 ? "documento" : "documentos"}`}
              </p>
            )}

            {showFail ? null : loading ? (
              <LoadingState
                variant="centered"
                className="py-12"
                label={!allStartups ? `Cargando los documentos de ${selectedCompany?.name ?? "la startup"}…` : undefined}
              />
            ) : docsFailed ? (
              docsStatus === 401 ? null : <LoadError what="los documentos" status={docsStatus} onRetry={retryDocs} forbiddenHint="Pídele acceso a la startup." />
            ) : companyFilter !== "all" ? (
              documents.length === 0 ? (
                <EmptyState
                  icon={FolderOpen}
                  title="Todavía no hay documentos compartidos."
                  description={`Aquí vas a ver lo que ${selectedCompany?.name ?? "la startup"} comparta contigo, para revisarlo sin pedirlo por correo. Si necesitas algo, usa Solicitar documento.`}
                />
              ) : (
                <>
                  <DataRoomBreadcrumbTrail
                    rootLabel={selectedCompany?.name ?? "Data Room"}
                    path={dataRoomBreadcrumbPath}
                    onNavigate={setCurrentFolderId}
                  />
                  {!loading && !docsFailed && total > documents.length && (
                    <p className={styles.help} role="status">
                      {`Se muestran ${documents.length} de ${total.toLocaleString("es-AR")} documentos. Para ver el resto, elige Todas las startups y busca ${selectedCompany?.name ?? "la startup"}.`}
                    </p>
                  )}
                  {dataRoomChildFolders.length === 0 && dataRoomDocs.length === 0 && !(currentFolderId === null && uncategorizedCount > 0) ? (
                    <Card>
                      <CardMessage tone="empty">
                        {total > documents.length
                          ? `No encontramos documentos en esta carpeta entre los ${documents.length.toLocaleString("es-AR")} cargados.`
                          : "Esta carpeta está vacía. La startup todavía no ha compartido documentos aquí."}
                      </CardMessage>
                    </Card>
                  ) : (
                    <Card className={styles.listCard}>
                      {dataRoomChildFolders.map((node) => {
                        const folder: DataRoomFolder = {
                          id: node.id,
                          company_id: companyFilter,
                          name: node.name,
                          parent_folder_id: null,
                          is_locked: false,
                          roadmap_pillar_ids: [],
                          order_index: 0,
                          created_at: "",
                        };
                        return (
                          <FolderRow
                            key={node.id}
                            folder={folder}
                            docCount={docsByFolderId.get(node.id)?.length ?? 0}
                            subfolderCount={node.children.length}
                            documentIds={[]}
                            canEdit={false}
                            isOwner={false}
                            companyId={null}
                            onOpen={() => setCurrentFolderId(node.id)}
                            onRename={() => {}}
                            onMove={() => {}}
                            onDelete={() => {}}
                          />
                        );
                      })}
                      {currentFolderId === null && uncategorizedCount > 0 && (
                        <div className={styles.row}>
                          <button type="button" onClick={() => setCurrentFolderId(ROOT_LEGACY_ID)} className={styles.rowMain}>
                            <Folder className={styles.icon} aria-hidden="true" />
                            <span className={styles.text}>
                              <span className={styles.name}>Sin categorizar</span>
                              <span className={styles.meta}>
                                Documentos subidos antes de las carpetas · {uncategorizedCount} documento{uncategorizedCount === 1 ? "" : "s"}
                              </span>
                            </span>
                          </button>
                        </div>
                      )}
                      {dataRoomDocs.map((doc) => (
                        <DocumentRow
                          key={doc.id}
                          doc={doc}
                          tasks={[]}
                          canEdit={false}
                          isOwner={false}
                          showRoadmapBadge={false}
                          onOpen={() => openDoc(doc)}
                          onUpload={() => {}}
                          onDelete={() => {}}
                          onLinkTask={() => {}}
                          onTogglePrivacy={() => {}}
                          onSetVerified={() => {}}
                        />
                      ))}
                    </Card>
                  )}
                </>
              )
            ) : outOfRange ? (
              <LoadingState variant="centered" className="py-12" />
            ) : documents.length === 0 && searching ? (
              <EmptyState
                icon={FolderOpen}
                title="Ningún documento coincide con tu búsqueda."
                description="Revisa el nombre del documento, de la startup o de la carpeta, o prueba con otra palabra."
                action={{ label: "Quitar búsqueda", onClick: clearSearch }}
              />
            ) : documents.length === 0 ? (
              <EmptyState
                icon={FolderOpen}
                title={selectedSegmentId ? "Ninguna startup de este segmento ha compartido documentos." : "Todavía no hay documentos compartidos."}
                description={
                  selectedSegmentId
                    ? "Prueba con otro segmento o elige Todas las startups. Aquí vas a ver lo que cada startup comparta contigo."
                    : "Aquí vas a ver lo que tus startups conectadas compartan contigo, para revisarlo sin pedirlo por correo. Elige una startup para solicitarle un documento."
                }
              />
            ) : (
              <>
              {showRecent && recent.length > 0 && (
                <section aria-labelledby="dr-recientes" className="space-y-2">
                  <h2 id="dr-recientes" className="text-md font-medium text-text-secondary">Subidos recientemente</h2>
                  <Card className={styles.listCard}>
                    {recent.map((doc) => (
                      <div key={doc.id} className={styles.row}>
                        <button type="button" onClick={() => openDoc(doc)} className={styles.rowMain}>
                          <span className={styles.docLink}>
                            <span className={styles.name}>
                              {doc.name}
                              {doc.company_name ? ` · ${doc.company_name}` : ""}
                            </span>
                            <span className={styles.metaCount}>
                              {doc.uploaded_by_name ? `${doc.uploaded_by_name} · ` : ""}
                              {new Date(doc.created_at).toLocaleDateString("es-AR", { day: "2-digit", month: "short" })}
                            </span>
                          </span>
                        </button>
                      </div>
                    ))}
                  </Card>
                </section>
              )}
              <div
                ref={listTopRef}
                role="group"
                tabIndex={-1}
                aria-label={`Documentos, página ${requestedPage} de ${pages}`}
                className="scroll-mt-6 rounded-btn outline-none focus-visible:shadow-focus"
              >
              <Card className={styles.listCard}>
                {groups.map((group) => {
                  const isOpen = searching || openGroupKey === group.key;
                  return (
                    <div key={group.key} className={styles.group}>
                      <button
                        type="button"
                        onClick={() => setOpenGroupKey(isOpen ? null : group.key)}
                        aria-expanded={isOpen}
                        className={styles.rowMain}
                      >
                        <Folder className={styles.icon} aria-hidden="true" />
                        <span className={styles.text}>
                          <span className={styles.name}>{group.label}</span>
                          <span className={styles.meta}>
                            {group.docs.length} archivo{group.docs.length === 1 ? "" : "s"}
                          </span>
                        </span>
                        {isOpen ? (
                          <ChevronDown className={styles.icon} aria-hidden="true" />
                        ) : (
                          <ChevronRight className={styles.icon} aria-hidden="true" />
                        )}
                      </button>
                      {isOpen && (
                        <div className={styles.subList}>
                          {group.docs.map((doc) => (
                            <div key={doc.id} className={styles.row}>
                              <button type="button" onClick={() => openDoc(doc)} className={cn(styles.rowMain, styles.subRow)}>
                                <span className={styles.docLink}>
                                  <span>
                                    <span className={styles.name}>
                                      {doc.name}
                                      {companyFilter === "all" && doc.company_name ? ` · ${doc.company_name}` : ""}
                                    </span>
                                    {!doc.is_public && (
                                      <span className={styles.meta}>
                                        Compartido con el fondo
                                        {doc.expires_at &&
                                          ` · vence el ${new Date(doc.expires_at).toLocaleDateString("es-AR", { day: "numeric", month: "short" })}`}
                                      </span>
                                    )}
                                  </span>
                                  <span className={styles.metaCount}>
                                    {doc.uploaded_by_name ? `${doc.uploaded_by_name} · ` : ""}
                                    {new Date(doc.created_at).toLocaleDateString("es-AR", { day: "2-digit", month: "short" })}
                                  </span>
                                </span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </Card>
              </div>
              </>
            )}
            {/* Un solo lugar para la paginación en la lista y en el error de página: así no se desmonta y el foco se queda en el botón. */}
            {showPagination && paginationBlock}
          </>
        )}
      </div>

      <AddRoadmapTaskDialog
        open={!!requestingFor}
        audience="fund"
        onOpenChange={(o) => !o && setRequestingFor(null)}
        title={`Solicitar documento a ${requestingFor?.name ?? ""}`}
        description="Se crea como una tarea que se completa con un documento en el Data Room. La startup la ve en sus Tareas, con el nombre de tu fondo, y sube el archivo desde ahí."
        defaultRequiresDoc
        onSaved={() => setRequestingFor(null)}
        companies={requestingFor ? [requestingFor] : []}
        hideTargetPicker
      />
    </AppLayout>
  );
}
