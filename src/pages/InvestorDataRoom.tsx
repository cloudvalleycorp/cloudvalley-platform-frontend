import { toast } from "sonner";
import { openExternalUrl } from "@/lib/safeUrl";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { Button, Card, CardMessage, SearchField, SelectField } from "@/components/ds";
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
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useDocumentViewTracking } from "@/hooks/useDocumentViewTracking";
import { useSegmentFilter } from "@/hooks/useSegmentFilter";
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

function InvestorDataRoomContent({ companies }: { companies: { id: string; name: string }[] }) {
  const [companyFilter, setCompanyFilter] = useState<string>("all");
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

  const { segments, selectedSegmentId, setSelectedSegmentId } = useSegmentFilter(companies);
  // Regla de UX confirmada en el mockup: angostar a una empresa puntual ya
  // determina el conjunto de documentos — combinarlo con un segmento no
  // hace nada o da cero resultados en silencio si esa empresa no está en
  // el segmento, lo cual lee como bug. Se deshabilita, no se ignora.
  const segmentDisabled = companyFilter !== "all";

  // Búsqueda y orden los resuelve el servidor (D179): el cliente ya no filtra sobre lo cargado. Solo en la vista de todas las
  // startups (la de una startup navega por carpetas). La búsqueda se envía tras una pausa al escribir.
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SharedDocumentSort>(DEFAULT_SHARED_DOCUMENT_SORT);
  const searchRef = useRef<HTMLInputElement>(null);
  const debouncedQuery = useDebouncedValue(query.trim(), 300);
  const allStartups = companyFilter === "all";
  const searching = allStartups && debouncedQuery !== "";
  const sortChanged = allStartups && sort !== DEFAULT_SHARED_DOCUMENT_SORT;

  const { documents, total, loading, isError: docsFailed, errorStatus: docsStatus, retry: retryDocs } = usePortfolioDocuments({
    companyIds: allStartups ? undefined : [companyFilter],
    segmentId: segmentDisabled ? undefined : selectedSegmentId,
    q: allStartups ? debouncedQuery : undefined,
    sort: allStartups ? sort : undefined,
  });
  useUnauthorizedRedirect(docsStatus);

  // "Subidos recientemente": los 5 últimos según el servidor (no los últimos de la página cargada). Solo sin búsqueda ni orden elegido.
  const showRecent = allStartups && !searching && !sortChanged;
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
              <SelectField label="Startup" className={styles.filterField} value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)}>
                <option value="all">Todas las startups</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </SelectField>
              <SegmentFilterSelect
                segments={segments}
                value={segmentDisabled ? undefined : selectedSegmentId}
                onChange={setSelectedSegmentId}
              />
              {companyFilter === "all" && (
                <SearchField
                  ref={searchRef}
                  label="Buscar documento"
                  className={styles.filterField}
                  placeholder="Documento o startup"
                  value={query}
                  maxLength={SHARED_DOCUMENT_SEARCH_MAX}
                  onChange={(e) => setQuery(e.target.value)}
                />
              )}
              {companyFilter === "all" && (
                <SelectField label="Ordenar por" className={styles.filterField} value={sort} onChange={(e) => setSort(e.target.value as SharedDocumentSort)}>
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

            {allStartups && !loading && !docsFailed && total > 0 && (
              <p className={styles.help} role="status">
                {searching
                  ? `${total} ${total === 1 ? "resultado" : "resultados"}`
                  : `${total} ${total === 1 ? "documento" : "documentos"}`}
                {total > documents.length && `. Se muestran los primeros ${documents.length}${searching ? "; afina la búsqueda para ver el resto" : ""}.`}
              </p>
            )}

            {loading ? (
              <LoadingState variant="centered" className="py-12" />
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
                  {dataRoomChildFolders.length === 0 && dataRoomDocs.length === 0 ? (
                    <Card>
                      <CardMessage tone="empty">Esta carpeta está vacía. La startup todavía no ha compartido documentos aquí.</CardMessage>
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
            ) : documents.length === 0 && searching ? (
              <EmptyState
                icon={FolderOpen}
                title="Ningún documento coincide con tu búsqueda."
                description="Revisa el nombre del documento, de la startup o de la carpeta, o prueba con otra palabra."
                action={{ label: "Quitar búsqueda", onClick: () => { setQuery(""); searchRef.current?.focus(); } }}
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
              </>
            )}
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
