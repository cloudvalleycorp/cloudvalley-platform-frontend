import { openExternalUrl } from "@/lib/safeUrl";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useUrlState } from "@/hooks/useUrlState";
import { Plus, Compass, FolderPlus, ChevronRight, Inbox, FolderOpen } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { ActionLink, Button, Card } from "@/components/ds";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import styles from "@/components/dataRoom/dataRoom.module.css";
import { SkeletonSection } from "@/components/SkeletonSection";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { FolderRow } from "@/components/dataRoom/FolderRow";
import { FolderNameDialog } from "@/components/dataRoom/FolderNameDialog";
import { FolderPickerDialog } from "@/components/dataRoom/FolderPickerDialog";
import { DocumentRow } from "@/components/dataRoom/DocumentRow";
import { StorageNotice } from "@/components/plan/StorageNotice";
import { UploadDialog } from "@/components/dataRoom/UploadDialog";
import { DataRoomGuide } from "@/components/dataRoom/DataRoomGuide";
import { CATALOG_CATEGORIES, findCategoryFolderId, type CatalogDocument } from "@/lib/dataRoomCatalog";
import { AccessManagementTab } from "@/components/dataRoom/AccessManagementTab";
import { useAuth } from "@/contexts/AuthContext";
import { useReadOnly } from "@/hooks/useReadOnly";
import { useDocuments } from "@/hooks/useDocuments";
import { useDocumentFolders } from "@/hooks/useDocumentFolders";
import { useDataRoomTasks } from "@/hooks/useDataRoomTasks";
import { useAllDocumentShares } from "@/hooks/useAllDocumentShares";
import { LEGACY_CATEGORY_LABELS, folderShareNames, folderSharingState, isDocumentShared, type DataRoomDocument, type FolderSharingState } from "@/lib/dataRoom";
import InvestorDataRoom from "@/pages/InvestorDataRoom";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { useSessionExpiredRedirect } from "@/hooks/useSessionExpiredRedirect";

// Sentinel de UI para el bucket de documentos legacy (folder_id: null,
// subidos antes de que existieran las carpetas reales) — nunca se manda al
// backend, solo direcciona qué filtra este componente localmente.
const UNCATEGORIZED = "__uncategorized__" as const;
type BrowseTarget = string | typeof UNCATEGORIZED | null; // null = raíz

function joinFundNames(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}` : names[0];
}

export default function DataRoom() {
  const { company_id, role, is_owner, loading: authLoading, user } = useAuth();
  const readOnly = useReadOnly();
  const docsQuery = useDocuments(company_id);
  const { documents, loading, uploadFile, createAndUpload, deleteDocument, togglePrivacy, setVerified, linkTask } = docsQuery;
  const folders = useDocumentFolders(company_id);
  const { isError: docsFailed, errorStatus: docsStatus, retry: retryDocs } = docsQuery;
  const loadFailed = docsFailed || folders.isError;
  const loadStatus = docsStatus ?? folders.errorStatus;
  const retryAll = () => {
    if (docsFailed) retryDocs();
    if (folders.isError) folders.retry();
  };
  const { tasks, isError: tasksFailed, errorStatus: tasksStatus, retry: retryTasks } = useDataRoomTasks(company_id);
  // Un solo disparo por pantalla: cualquier lectura con 401 lleva a /login?next= con recarga completa.
  useSessionExpiredRedirect(loadStatus === 401 || tasksStatus === 401 ? 401 : (loadStatus ?? tasksStatus));
  // Mismo query que AccessManagementTab (misma queryKey vía react-query,
  // sin request duplicado) — se reusa acá solo para saber qué carpetas ya
  // tienen algún share activo, sin agregar ningún fetch nuevo del lado
  // backend (list-all-document-shares no tiene equivalente por-carpeta).
  const { shares: allShares, loading: sharesLoading, isError: sharesFailed } = useAllDocumentShares(company_id, !!is_owner);
  const sharedFolderIds = useMemo(
    () => new Set(allShares.filter((s) => s.resource_type === "folder" && !s.is_expired && s.folder_id).map((s) => s.folder_id!)),
    [allShares]
  );

  // Pestaña y carpeta viven en la URL (?tab=explore|access, ?folder=<id>|uncategorized): push, para que Atrás vuelva a la carpeta anterior.
  const [tabParam, setTabParam, { invalid: tabInvalida }] = useUrlState<"explore" | "access">("tab", "explore", { allowed: ["explore", "access"] });
  // Sin carpetas ni documentos no hay nada que compartir: "Accesos" no se ofrece (ni se abre desde un enlace viejo).
  const roomIsEmpty = !loading && !folders.loading && !loadFailed && folders.folders.length === 0 && documents.every((d) => !!d.folder_id);
  // Accesos lo lista solo quien administra la cuenta (el servidor responde 403 a un miembro): un enlace ?tab=access cae en Explorar.
  const tab: "explore" | "access" = tabParam === "access" && !!is_owner && !roomIsEmpty ? "access" : "explore";
  const setTab = (t: "explore" | "access") => setTabParam(t);
  const [carpetaParam, setCarpetaParam] = useUrlState<string>("folder", "");
  const current: BrowseTarget = carpetaParam === "" ? null : carpetaParam === "uncategorized" ? UNCATEGORIZED : carpetaParam;
  const setCurrent = (t: BrowseTarget) => setCarpetaParam(t === null ? "" : t === UNCATEGORIZED ? "uncategorized" : t);
  useEffect(() => {
    if (tabInvalida) toast.info(`No reconocemos la pestaña "${tabInvalida}". Mostramos Explorar.`);
  }, [tabInvalida]);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [creatingFolderBusy, setCreatingFolderBusy] = useState(false);
  const [renamingFolder, setRenamingFolder] = useState<{ id: string; name: string } | null>(null);
  const [renamingFolderBusy, setRenamingFolderBusy] = useState(false);
  const [movingFolder, setMovingFolder] = useState<{ id: string; name: string } | null>(null);
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<{ id: string; name: string } | null>(null);
  const [deletingFolderBusy, setDeletingFolderBusy] = useState(false);
  const [addingDocument, setAddingDocument] = useState(false);
  // Ítem de la guía que se está subiendo: su carpeta se resuelve (o se crea) al guardar.
  const [guideItem, setGuideItem] = useState<CatalogDocument | null>(null);
  const [savingUpload, setSavingUpload] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState<DataRoomDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Deep-link desde Data Readiness del Dashboard (?doc=<document_id>) — mismo
  // patrón single-use que ?report=/?doc= en InvestorCompany.tsx.
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkDocId = useRef(searchParams.get("doc")).current;
  const [highlightedDocId, setHighlightedDocId] = useState<string | null>(null);
  useEffect(() => {
    if (!deepLinkDocId || documents.length === 0) return;
    const doc = documents.find((d) => d.id === deepLinkDocId);
    const next = new URLSearchParams(searchParams);
    if (doc) {
      next.delete("tab");
      if (doc.folder_id) next.set("folder", doc.folder_id);
      else next.set("folder", "uncategorized");
      setHighlightedDocId(deepLinkDocId);
    }
    next.delete("doc");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkDocId, documents]);
  useEffect(() => {
    if (!highlightedDocId) return;
    const el = document.getElementById(`doc-${highlightedDocId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightedDocId, current]);

  // Regla 9: una carpeta que no existe (borrada o enlace viejo) vuelve a la raíz con un aviso.
  useEffect(() => {
    if (current === null || current === UNCATEGORIZED || folders.loading || folders.isError) return;
    if (!folders.byId.has(current)) {
      toast.info("No encontramos esa carpeta. Puede que se haya eliminado. Mostramos la raíz del Data Room.");
      setCarpetaParam("", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, folders.loading, folders.byId]);

  const currentFolderId = current === null || current === UNCATEGORIZED ? null : current;
  const breadcrumb = current === null || current === UNCATEGORIZED ? [] : folders.pathTo(currentFolderId);
  // Dónde se sube: si la carpeta (o una ancestra) llega a algún fondo. El dueño lo sabe por la lista de shares cuando cargó sin error;
  // el miembro, o el dueño con esa consulta cargando o fallada, lo lee de los documentos de la carpeta (shared_via_folder). Sin dato: "unknown".
  const folderChainIds = breadcrumb.map((f) => f.id);
  const folderSharing = folderSharingState({
    sharesReady: !!is_owner && !sharesLoading && !sharesFailed,
    folderChainIds,
    sharedFolderIds,
    folderDocuments: documents.filter((d) => d.folder_id === currentFolderId),
  });
  // Con quién se comparte una carpeta (ella o una ancestra): solo el dueño con la consulta de shares cargada lo sabe.
  const sharedWithNames = (folderId: string): string[] =>
    is_owner && !sharesLoading && !sharesFailed ? folderShareNames(allShares, folders.pathTo(folderId).map((f) => f.id)) : [];
  const folderShareNamesNow = is_owner && !sharesLoading && !sharesFailed ? folderShareNames(allShares, folderChainIds) : [];
  // La guía sube a la carpeta de su categoría: el aviso de visibilidad se calcula sobre esa carpeta, no sobre la que está abierta.
  // Si todavía no existe, se crea al guardar y nace sin compartir.
  const guideCategory = guideItem ? CATALOG_CATEGORIES.find((c) => c.key === guideItem.category) : undefined;
  const guideFolderId = guideCategory && company_id ? findCategoryFolderId(guideCategory, company_id, folders.folders) : null;
  const guideChainIds = guideFolderId ? folders.pathTo(guideFolderId).map((f) => f.id) : [];
  const guideFolderSharing: FolderSharingState = guideFolderId
    ? folderSharingState({
        sharesReady: !!is_owner && !sharesLoading && !sharesFailed,
        folderChainIds: guideChainIds,
        sharedFolderIds,
        folderDocuments: documents.filter((d) => d.folder_id === guideFolderId),
      })
    : "private";
  const guideShareNames = guideFolderId && is_owner && !sharesLoading && !sharesFailed ? folderShareNames(allShares, guideChainIds) : [];

  const childFolders = useMemo(() => {
    if (current === null) return folders.tree;
    if (current === UNCATEGORIZED) return [];
    return folders.nodeById.get(current)?.children ?? [];
  }, [folders.tree, folders.nodeById, current]);

  const docCountByFolder = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of documents) {
      if (!d.folder_id) continue;
      map.set(d.folder_id, (map.get(d.folder_id) ?? 0) + 1);
    }
    return map;
  }, [documents]);

  // Para "Ver actividad" de una carpeta (FolderAnalyticsSheet) — todos los
  // document_id de esa carpeta y sus subcarpetas.
  const documentIdsUnderFolder = (folderId: string): string[] => {
    const ids = folders.descendantIds(folderId);
    return documents.filter((d) => d.folder_id && ids.has(d.folder_id)).map((d) => d.id);
  };

  const uncategorizedDocs = useMemo(() => documents.filter((d) => !d.folder_id), [documents]);
  const visibleDocs = useMemo(() => {
    if (current === UNCATEGORIZED) return uncategorizedDocs;
    if (current === null) return [];
    return documents.filter((d) => d.folder_id === current);
  }, [documents, current, uncategorizedDocs]);

  const totalUploaded = documents.filter((d) => d.status !== "missing").length;
  const totalMissing = documents.length - totalUploaded;
  const totalShared = documents.filter((d) => d.status !== "missing" && isDocumentShared(d)).length;

  if (authLoading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  // Rediseño Investor (2026-08-23): misma ruta /data-room, role-branched —
  // useDocuments/useDataRoomTasks arriba no pisan nada del lado investor
  // (company_id es null para ese rol, quedan deshabilitados solos). Cero
  // cambios al resto de este archivo, 100% experiencia del founder.
  if (role === "investor") return <InvestorDataRoom />;
  if (role !== "user") return <WrongRoleScreen area="startup" />;

  const openDoc = (doc: DataRoomDocument) => {
    if (doc.file_url && !openExternalUrl(doc.file_url)) toast.error("No pudimos abrir el documento. Prueba de nuevo.");
  };

  const confirmDelete = async () => {
    if (!deletingDoc) return;
    setDeleting(true);
    const ok = await deleteDocument(deletingDoc.id);
    setDeleting(false);
    if (ok) setDeletingDoc(null);
  };

  const handleDeleteFolder = async () => {
    if (!confirmDeleteFolder) return;
    setDeletingFolderBusy(true);
    const ok = await folders.deleteFolder(confirmDeleteFolder.id);
    setDeletingFolderBusy(false);
    if (ok) setConfirmDeleteFolder(null);
  };

  const currentFolderName =
    current === UNCATEGORIZED ? "Sin categorizar" : current === null ? "Data Room" : folders.byId.get(current)?.name ?? "Data Room";

  const showTabs = !!is_owner && !roomIsEmpty;
  const view =
    tab === "access" ? (
      <AccessManagementTab companyId={company_id} documentIdsUnderFolder={documentIdsUnderFolder} onExplore={() => setTab("explore")} />
    ) : (
      <>
        {/* Breadcrumbs: en la raíz (o con el Data Room vacío) repetirían el título de la página y no llevan a ningún lado. */}
        {!roomIsEmpty && current !== null && (
        <nav aria-label="Ruta de carpetas" className={styles.crumbs}>
          {current === null ? (
            // Ya estás en la raíz: no es un botón, no haría nada.
            <span aria-current="page" className={cn(styles.crumb, styles.crumbCurrent)}>
              Data Room
            </span>
          ) : (
            <ActionLink asChild>
              <button type="button" onClick={() => setCurrent(null)}>
                Data Room
              </button>
            </ActionLink>
          )}
          {current === UNCATEGORIZED && (
            <span className={styles.crumb}>
              <ChevronRight className={styles.icon} aria-hidden="true" />
              <span aria-current="page" className={styles.crumbCurrent}>Sin categorizar</span>
            </span>
          )}
          {breadcrumb.map((f, i) => (
            <span key={f.id} className={styles.crumb}>
              <ChevronRight className={styles.icon} aria-hidden="true" />
              <ActionLink asChild current={i === breadcrumb.length - 1}>
                <button type="button" onClick={() => setCurrent(f.id)}>
                  {f.name}
                </button>
              </ActionLink>
            </span>
          ))}
        </nav>
        )}

        {deepLinkDocId && highlightedDocId === deepLinkDocId && (
          <div className={styles.notice}>
            <Compass className={styles.icon} aria-hidden="true" />
            Llegaste desde el Dashboard: este documento necesita atención.
          </div>
        )}

        {(loading || folders.loading) ? (
          <SkeletonSection rows={6} columns={3} />
        ) : loadFailed ? (
          loadStatus === 401 ? null : <LoadError what="el Data Room" status={loadStatus} onRetry={retryAll} />
        ) : (
          <>
            <StorageNotice className="mb-4" />
            {tasksFailed && tasksStatus !== 401 && (
              <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 text-base text-text-secondary">
                No pudimos cargar las tareas del Roadmap: no podrás vincular documentos a una tarea hasta que carguen.
                <Button size="sm" variant="secondary" onClick={retryTasks}>Reintentar</Button>
              </div>
            )}
            {/* Con el Data Room vacío el vacío de abajo ya ofrece "Crear carpeta": la barra no lo repite. */}
            {!roomIsEmpty && (
            <div className={cn(styles.toolbar, styles.toolbarSpaced)}>
              {/* Una sola primary: dentro de una carpeta es "Agregar documento"; fuera de ella, "Nueva carpeta". */}
              <Button
                variant={current !== null && current !== UNCATEGORIZED ? "secondary" : "primary"}
                onClick={() => setCreatingFolder(true)}
                icon={<FolderPlus aria-hidden="true" />}
                {...readOnly.writeProps}
              >
                Nueva carpeta
              </Button>
              {current !== null && current !== UNCATEGORIZED && (
                <Button variant="primary" onClick={() => setAddingDocument(true)} icon={<Plus aria-hidden="true" />} {...readOnly.writeProps}>
                  Agregar documento
                </Button>
              )}
            </div>
            )}

            {roomIsEmpty ? (
              // Data Room vacío: la guía es el punto de partida (ADR-0092). Crear una carpeta propia queda como alternativa en una línea,
              // arriba de la guía para que se vea sin recorrer los 26 ítems (N2); en solo lectura, la explicación común de qué hacer (N5).
              <>
                <p className={styles.guideAlternative}>
                  {readOnly.readOnly ? readOnly.explanation : "También puedes ordenar tus documentos en carpetas propias."}
                  {!readOnly.readOnly && (
                    <Button variant="secondary" size="sm" icon={<FolderPlus aria-hidden="true" />} onClick={() => setCreatingFolder(true)}>
                      Crear carpeta
                    </Button>
                  )}
                </p>
                <DataRoomGuide documents={documents} canUpload={!readOnly.readOnly} onUpload={(item) => setGuideItem(item)} />
              </>
            ) : (
              <>
              {/* Sin overflow-hidden (regla CLAUDE.md): las acciones de cada fila bajan de línea en pantallas angostas. */}
              <Card className={styles.listCard}>
                {childFolders.length === 0 && visibleDocs.length === 0 && current !== null ? (
                  <EmptyState
                    bordered={false}
                    icon={FolderOpen}
                    title="Esta carpeta está vacía."
                    description={
                      readOnly.readOnly
                        ? "Aquí vas a ver los documentos y subcarpetas de esta carpeta. Tu startup está en solo lectura: por ahora no puedes agregar documentos."
                        : current === UNCATEGORIZED
                          ? "Aquí quedan los documentos subidos antes de las carpetas. Para agregar uno, abre una carpeta."
                          : "Aquí vas a ver los documentos y subcarpetas de esta carpeta. Súbelos para tenerlos listos cuando tu fondo los pida."
                    }
                    // En "Sin categorizar" no se sube nada (no es una carpeta real): no se ofrece una acción que no puede guardar.
                    action={
                      readOnly.readOnly || current === UNCATEGORIZED
                        ? undefined
                        : { label: "Agregar documento", onClick: () => setAddingDocument(true) }
                    }
                  />
                ) : (
                  <>
                    {childFolders.map((f) => (
                      <FolderRow
                        key={f.id}
                        folder={f}
                        docCount={docCountByFolder.get(f.id) ?? 0}
                        subfolderCount={f.children.length}
                        documentIds={documentIdsUnderFolder(f.id)}
                        isShared={sharedFolderIds.has(f.id)}
                        canEdit
                        isOwner={is_owner}
                        companyId={company_id}
                        onOpen={() => setCurrent(f.id)}
                        onRename={() => setRenamingFolder({ id: f.id, name: f.name })}
                        onMove={() => setMovingFolder({ id: f.id, name: f.name })}
                        onDelete={() => setConfirmDeleteFolder({ id: f.id, name: f.name })}
                      />
                    ))}
                    {current === null && uncategorizedDocs.length > 0 && (
                      <div className={styles.row}>
                        <button type="button" onClick={() => setCurrent(UNCATEGORIZED)} className={styles.rowMain}>
                          <Inbox className={styles.icon} aria-hidden="true" />
                          <span className={styles.text}>
                            <span className={styles.name}>Sin categorizar</span>
                            <span className={styles.meta}>
                              Documentos subidos antes de las carpetas · {uncategorizedDocs.length} documento
                              {uncategorizedDocs.length === 1 ? "" : "s"}
                            </span>
                          </span>
                        </button>
                      </div>
                    )}
                    {visibleDocs.map((doc) => (
                      <DocumentRow
                        key={doc.id}
                        doc={doc}
                        tasks={tasks}
                        canEdit
                        isOwner={is_owner}
                        companyId={company_id}
                        highlighted={doc.id === highlightedDocId}
                        onOpen={() => openDoc(doc)}
                        onUpload={(file) => uploadFile(doc.id, file)}
                        onDelete={() => setDeletingDoc(doc)}
                        onLinkTask={(taskId) => linkTask(doc.id, taskId)}
                        onTogglePrivacy={(next) => togglePrivacy(doc.id, next)}
                        onSetVerified={(next) => setVerified(doc.id, next)}
                        legacyCategoryLabel={doc.category ? LEGACY_CATEGORY_LABELS[doc.category] : undefined}
                      />
                    ))}
                  </>
                )}
              </Card>
              {/* Con contenido propio, la guía va debajo: no empuja las carpetas del usuario fuera de la pantalla (ADR-0092). */}
              {current === null && (
                <DataRoomGuide documents={documents} canUpload={!readOnly.readOnly} onUpload={(item) => setGuideItem(item)} />
              )}
              </>
            )}
          </>
        )}
      </>
    );

  return (
    <AppLayout>
      <div className="page-container">
        <PageHeader
          size="compact"
          title="Data Room"
          subtitle={
            loadFailed || documents.length === 0
              ? "Tus documentos en carpetas, para compartirlos con tu fondo."
              : `Tus documentos en carpetas, para compartirlos con tu fondo. ${totalUploaded} ${totalUploaded === 1 ? "documento" : "documentos"}${totalShared > 0 ? ` · ${totalShared} ${totalShared === 1 ? "compartido" : "compartidos"}` : ""}${totalMissing > 0 ? ` · ${totalMissing} por subir` : ""}.`
          }
        />

        {/* Explorar y Accesos son vistas, no acciones (FND-34): pestañas bajo el encabezado. Solo el dueño, y con algo que compartir. */}
        {showTabs ? (
          <Tabs value={tab} onValueChange={(v) => setTab(v === "access" ? "access" : "explore")}>
            <TabsList aria-label="Vista del Data Room" className="mb-4">
              <TabsTrigger value="explore">Explorar</TabsTrigger>
              <TabsTrigger value="access">Accesos</TabsTrigger>
            </TabsList>
            <TabsContent value="explore" className="mt-0">{tab === "explore" && view}</TabsContent>
            <TabsContent value="access" className="mt-0">{tab === "access" && view}</TabsContent>
          </Tabs>
        ) : (
          view
        )}
      </div>

      <FolderNameDialog
        open={creatingFolder}
        onOpenChange={setCreatingFolder}
        mode="create"
        busy={creatingFolderBusy}
        onSubmit={async (name) => {
          setCreatingFolderBusy(true);
          const id = await folders.createFolder(name, currentFolderId);
          setCreatingFolderBusy(false);
          if (id) setCreatingFolder(false);
        }}
      />

      <FolderNameDialog
        open={!!renamingFolder}
        onOpenChange={(o) => !o && setRenamingFolder(null)}
        mode="rename"
        initialName={renamingFolder?.name}
        busy={renamingFolderBusy}
        onSubmit={async (name) => {
          if (!renamingFolder) return;
          setRenamingFolderBusy(true);
          const ok = await folders.renameFolder(renamingFolder.id, name);
          setRenamingFolderBusy(false);
          if (ok) setRenamingFolder(null);
        }}
      />

      {movingFolder && (
        <FolderPickerDialog
          open={!!movingFolder}
          onOpenChange={(o) => !o && setMovingFolder(null)}
          title={`Mover "${movingFolder.name}"`}
          description={`Elige la carpeta destino, o la raíz. Quien tenga acceso a la carpeta destino verá lo que contiene la carpeta que muevas.${
            sharedWithNames(movingFolder.id).length > 0
              ? ` Hoy ${joinFundNames(sharedWithNames(movingFolder.id))} la ve por su ubicación actual: si el destino no está compartido, dejará de verla.`
              : ""
          }`}
          tree={folders.tree}
          excludeIds={folders.descendantIds(movingFolder.id)}
          allowRoot
          confirmLabel="Mover aquí"
          onCreateFolder={folders.createFolder}
          onConfirm={async (targetId) => {
            const ok = await folders.moveFolder(movingFolder.id, targetId);
            if (ok) setMovingFolder(null);
          }}
        />
      )}

      <UploadDialog
        open={addingDocument}
        onOpenChange={setAddingDocument}
        folderLabel={currentFolderName}
        tasks={tasks}
        busy={savingUpload}
        isOwner={is_owner}
        folderSharing={folderSharing}
        folderShareNames={folderShareNamesNow}
        notice={<StorageNotice />}
        onSubmit={async ({ name, file, taskId, isPublic }) => {
          if (currentFolderId === null) return;
          setSavingUpload(true);
          const ok = await createAndUpload(currentFolderId, name, file, taskId, isPublic);
          setSavingUpload(false);
          if (ok) setAddingDocument(false);
        }}
      />

      <UploadDialog
        open={!!guideItem}
        onOpenChange={(o) => !o && setGuideItem(null)}
        folderLabel={CATALOG_CATEGORIES.find((c) => c.key === guideItem?.category)?.name ?? ""}
        tasks={tasks}
        busy={savingUpload}
        isOwner={is_owner}
        folderSharing={guideFolderSharing}
        folderShareNames={guideShareNames}
        notice={<StorageNotice />}
        fixedName={guideItem?.name ?? null}
        defaultPublic={false}
        onSubmit={async ({ name, file, isPublic }) => {
          const category = CATALOG_CATEGORIES.find((c) => c.key === guideItem?.category);
          if (!guideItem || !category || !company_id) return;
          setSavingUpload(true);
          // La carpeta de la categoría: la migrada o una con su nombre en la raíz; si no existe, se crea.
          const folderId = findCategoryFolderId(category, company_id, folders.folders) ?? (await folders.createFolder(category.name, null));
          const ok = folderId ? await createAndUpload(folderId, name, file, null, isPublic, guideItem.key) : false;
          setSavingUpload(false);
          if (ok) setGuideItem(null);
        }}
      />

      <ConfirmationDialog
        open={!!deletingDoc}
        onOpenChange={(open) => !open && setDeletingDoc(null)}
        title="Eliminar documento"
        description={
          <>
            Se eliminará <strong>{deletingDoc?.name}</strong> del Data Room. Esta acción no se puede deshacer.
          </>
        }
        confirmLabel="Eliminar documento"
        variant="destructive"
        busy={deleting}
        onConfirm={confirmDelete}
      />

      <ConfirmationDialog
        open={!!confirmDeleteFolder}
        onOpenChange={(open) => !open && setConfirmDeleteFolder(null)}
        title="Eliminar carpeta"
        description={
          <>
            Se eliminará la carpeta <strong>{confirmDeleteFolder?.name}</strong>. Solo se puede eliminar si está
            vacía, mueves o borras su contenido primero.
            {confirmDeleteFolder && sharedWithNames(confirmDeleteFolder.id).length > 0 && (
              <> Está compartida con {joinFundNames(sharedWithNames(confirmDeleteFolder.id))}: dejará de aparecerle.</>
            )}
          </>
        }
        confirmLabel="Eliminar carpeta"
        variant="destructive"
        busy={deletingFolderBusy}
        onConfirm={handleDeleteFolder}
      />
    </AppLayout>
  );
}
