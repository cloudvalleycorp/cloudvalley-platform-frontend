import { track } from "@/lib/analytics";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { handleMembershipError } from "@/lib/membership";
import { uploadCodeMessage, validateUploadFile, DEFAULT_MAX_UPLOAD_BYTES, parseUploadHeaders, retryAfterSeconds, uploadRateLimitedMessage } from "@/lib/uploadValidation";
import { storageLimitMessage } from "@/lib/storageLimits";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import {
  LIST_DOCUMENTS_URL,
  CREATE_DOCUMENT_URL,
  GET_DOCUMENT_UPLOAD_URL,
  CONFIRM_DOCUMENT_UPLOAD_URL,
  DELETE_DOCUMENT_URL,
  UPDATE_DOCUMENT_PRIVACY_URL,
  LINK_DOCUMENT_TASK_URL,
  SET_DOCUMENT_VERIFIED_URL,
  type DataRoomDocument,
  SIGNED_URL_QUERY_OPTIONS,
} from "@/lib/dataRoom";

/**
 * Errores de Data Room con código estable del servidor (file_type_not_allowed, file_too_large, invalid_size,
 * upload_not_found, owner_required): se muestra su mensaje claro. Cualquier otro error sigue el camino común.
 * Devuelve true si ya lo mostró (el llamador corta).
 */
async function handleDocumentError(res: Response, maxBytes?: number, onPlanLimit?: () => void): Promise<boolean> {
  if (res.ok) return false;
  if (res.status === 409 || res.status === 413 || res.status === 503) {
    // Límites del plan (storage_limit_reached, documents_limit_reached, workbooks_limit_reached, file_too_large, storage_check_failed).
    // El archivo elegido no se pierde: el diálogo sigue abierto. Se refresca el uso para que el aviso refleje el estado real.
    const body = await res.clone().json().catch(() => null);
    const limitMsg = storageLimitMessage(body);
    if (limitMsg) {
      toast.error(limitMsg, { duration: 12000 });
      onPlanLimit?.();
      return true;
    }
  }
  if (res.status === 429) {
    const body = await res.clone().json().catch(() => null);
    if (body?.code === "upload_rate_limited") {
      toast.error(uploadRateLimitedMessage(retryAfterSeconds(body, res.headers.get("Retry-After"))));
      return true;
    }
  }
  if (res.status === 400 || res.status === 403 || res.status === 404) {
    const body = await res.clone().json().catch(() => null);
    const msg = uploadCodeMessage(body?.code, typeof body?.max_bytes === "number" ? body.max_bytes : maxBytes);
    if (msg) {
      toast.error(msg);
      return true;
    }
  }
  return handleMembershipError(res);
}

async function fetchDocuments(companyId: string): Promise<DataRoomDocument[]> {
  const res = await fetch(`${LIST_DOCUMENTS_URL}?company_id=${encodeURIComponent(companyId)}`, {
    credentials: "include",
  });
  assertOk(res); // un error del servidor no es "sin documentos"
  const data = await res.json();
  return Array.isArray(data?.documents) ? data.documents : [];
}

/**
 * Data layer de Data Room — habla exclusivamente con el gateway de Cloud
 * Functions (ver el plan). No va a devolver datos reales
 * hasta que backend despliegue los endpoints pedidos (list-documents,
 * create-document, get/confirm-document-upload-url, delete-document,
 * update-document-privacy, link-document-task, set-document-verified).
 */
export function useDocuments(companyId: string | null) {
  const queryClient = useQueryClient();
  const queryKey = ["data-room-documents", companyId] as const;

  const { data: documents = [], isLoading: loading, error, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchDocuments(companyId!),
    enabled: !!companyId,
    retry: retryUnlessClientError,
    ...SIGNED_URL_QUERY_OPTIONS,
  });

  const reload = () => {
    // El uso de espacio cambia al subir o borrar: se refresca el dato de "Tu plan" que alimenta el aviso.
    void queryClient.invalidateQueries({ queryKey: ["my-plan"] });
    // Subir o vincular un documento a una tarea la cumple en el servidor: el Roadmap, el Data Room y el Dashboard no deben
    // seguir mostrándola pendiente con datos viejos (INV-08).
    void queryClient.invalidateQueries({ queryKey: ["roadmap"] });
    void queryClient.invalidateQueries({ queryKey: ["data-room-tasks"] });
    return queryClient.invalidateQueries({ queryKey });
  };
  const refreshPlanUsage = () => void queryClient.invalidateQueries({ queryKey: ["my-plan"] });

  const setLocalDocs = (updater: (prev: DataRoomDocument[]) => DataRoomDocument[]) => {
    queryClient.setQueryData<DataRoomDocument[]>(queryKey, (prev) => updater(prev ?? []));
  };

  /** Borra un documento sin avisar en pantalla (rollback de una subida fallida). false si no se pudo. */
  const removeSilently = async (documentId: string): Promise<boolean> => {
    try {
      const res = await fetch(DELETE_DOCUMENT_URL, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, document_id: documentId }),
      });
      return res.ok;
    } catch {
      return false;
    }
  };

  /** Crea el documento y sube el archivo en un solo paso (usado por "Agregar documento"). */
  const createAndUpload = async (
    folderId: string,
    name: string,
    file: File,
    taskId: string | null,
    isPublic: boolean,
    catalogKey: string | null = null
  ): Promise<boolean> => {
    if (!companyId) return false;
    // M19: antes de crear el documento (si no, quedaría un documento vacío sin archivo).
    const invalid = validateUploadFile(file);
    if (invalid) {
      toast.error(invalid);
      return false;
    }
    try {
      const createRes = await fetch(CREATE_DOCUMENT_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: companyId,
          folder_id: folderId,
          name,
          task_id: taskId,
          is_public: isPublic,
          ...(catalogKey ? { catalog_key: catalogKey } : {}),
        }),
      });
      if (await handleDocumentError(createRes, undefined, refreshPlanUsage)) return false;
      const { document_id } = await createRes.json();
      const ok = await uploadFile(document_id, file);
      if (!ok) {
        // D-02: un documento sin archivo no debe quedar visible ni duplicarse al reintentar.
        const removed = await removeSilently(document_id);
        if (!removed) toast.error("El documento quedó sin archivo. Elimínalo desde la lista antes de volver a subirlo.");
      }
      reload();
      return ok;
    } catch {
      toast.error("No se pudo crear el documento");
      return false;
    }
  };

  /** Sube (o reemplaza) el archivo de un documento ya creado. */
  const uploadFile = async (documentId: string, file: File): Promise<boolean> => {
    if (!companyId) return false;
    const wasReviewed = documents.find((d) => d.id === documentId)?.status === "verified";
    const invalid = validateUploadFile(file);
    if (invalid) {
      toast.error(invalid);
      return false;
    }
    try {
      // Pide la URL firmada. Devuelve null si el error ya se mostró (límites, 429, sesión).
      const requestTarget = async () => {
        const urlRes = await fetch(GET_DOCUMENT_UPLOAD_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            company_id: companyId,
            document_id: documentId,
            file_name: file.name,
            content_type: file.type || "application/octet-stream",
            size_bytes: file.size,
            supports_upload_headers: true,
          }),
        });
        if (await handleDocumentError(urlRes, undefined, refreshPlanUsage)) return null;
        return (await urlRes.json()) as { upload_url: string; storage_path: string; max_bytes?: number; upload_headers?: unknown };
      };
      let target = await requestTarget();
      if (!target) return false;
      // El servidor puede tener un tope distinto al por defecto: si ya lo dijo, se respeta.
      const max_bytes = target.max_bytes;
      if (typeof max_bytes === "number" && max_bytes > 0 && max_bytes !== DEFAULT_MAX_UPLOAD_BYTES) {
        const tooBig = validateUploadFile(file, max_bytes);
        if (tooBig) {
          toast.error(tooBig);
          return false;
        }
      }

      // upload_headers (si vienen) se reenvían tal cual: van firmados en la URL. Sin ellos se sube como antes.
      const put = async (t: NonNullable<typeof target>): Promise<Response> => {
        const headers = parseUploadHeaders(t.upload_headers);
        try {
          return await fetch(t.upload_url, { method: "PUT", body: file, ...(headers ? { headers } : {}) });
        } catch (err) {
          // Error de red: lo más probable es que el navegador bloqueara la preflight CORS contra el bucket.
          console.warn("La subida al almacenamiento falló antes de recibir respuesta (posible bloqueo CORS del bucket)", err);
          throw err;
        }
      };
      let putRes = await put(target);
      if (putRes.status === 412) {
        // Objeto de un solo uso o precondición: una sola URL nueva y un solo reintento.
        target = await requestTarget();
        if (!target) return false;
        putRes = await put(target);
      }
      if (!putRes.ok) {
        toast.error("No se pudo subir el archivo");
        return false;
      }
      const storage_path = target.storage_path;

      const confirmRes = await fetch(CONFIRM_DOCUMENT_UPLOAD_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, document_id: documentId, storage_path }),
      });
      if (await handleDocumentError(confirmRes, undefined, refreshPlanUsage)) return false;
      track("data_loaded", { kind: "document" });
      toast.success(wasReviewed ? "Archivo reemplazado. Vuelve a figurar sin revisar." : "Documento cargado");
      reload();
      return true;
    } catch {
      toast.error("No se pudo subir el archivo");
      return false;
    }
  };

  const deleteDocument = async (documentId: string): Promise<boolean> => {
    if (!companyId) return false;
    try {
      const res = await fetch(DELETE_DOCUMENT_URL, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, document_id: documentId }),
      });
      if (await handleDocumentError(res)) return false;
      toast.success("Documento eliminado");
      reload();
      return true;
    } catch {
      toast.error("No se pudo eliminar el documento");
      return false;
    }
  };

  const togglePrivacy = async (documentId: string, next: boolean) => {
    if (!companyId) return;
    // Se revierte al valor que había antes del clic, no al contrario de `next`.
    const previous = documents.find((d) => d.id === documentId)?.is_public ?? !next;
    setLocalDocs((prev) => prev.map((d) => (d.id === documentId ? { ...d, is_public: next } : d)));
    try {
      const res = await fetch(UPDATE_DOCUMENT_PRIVACY_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, document_id: documentId, is_public: next }),
      });
      if (await handleDocumentError(res)) {
        setLocalDocs((prev) => prev.map((d) => (d.id === documentId ? { ...d, is_public: previous } : d)));
      }
    } catch {
      toast.error("No se pudo actualizar la privacidad");
      setLocalDocs((prev) => prev.map((d) => (d.id === documentId ? { ...d, is_public: previous } : d)));
    }
  };

  const setVerified = async (documentId: string, verified: boolean) => {
    if (!companyId) return;
    const prevDoc = documents.find((d) => d.id === documentId);
    const restore = () =>
      setLocalDocs((prev) =>
        prev.map((d) =>
          d.id === documentId && prevDoc
            ? { ...d, status: prevDoc.status, verified_at: prevDoc.verified_at, verified_by: prevDoc.verified_by }
            : d,
        ),
      );
    setLocalDocs((prev) =>
      prev.map((d) =>
        d.id === documentId
          ? { ...d, status: verified ? "verified" : "uploaded", verified_at: verified ? new Date().toISOString() : null }
          : d,
      ),
    );
    try {
      const res = await fetch(SET_DOCUMENT_VERIFIED_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, document_id: documentId, verified }),
      });
      if (await handleDocumentError(res)) {
        restore();
      } else {
        toast.success(verified ? "Marcado como revisado." : "Ya no figura como revisado.");
      }
    } catch {
      toast.error("No pudimos actualizar el estado. Inténtalo de nuevo.");
      restore();
    }
  };

  const linkTask = async (documentId: string, taskId: string | null): Promise<boolean> => {
    if (!companyId) return false;
    try {
      const res = await fetch(LINK_DOCUMENT_TASK_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, document_id: documentId, task_id: taskId }),
      });
      if (await handleMembershipError(res)) return false;
      reload();
      return true;
    } catch {
      toast.error("No se pudo vincular la tarea");
      return false;
    }
  };

  return {
    documents,
    loading,
    /** Estado HTTP del fallo de carga (null si fue de red); `isError` distingue "falló" de "vacío". */
    isError: !!error,
    errorStatus: errorStatus(error),
    retry: () => refetch(),
    reload,
    createAndUpload,
    uploadFile,
    deleteDocument,
    togglePrivacy,
    setVerified,
    linkTask,
  };
}
