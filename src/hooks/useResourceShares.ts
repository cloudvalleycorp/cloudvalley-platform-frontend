import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { handleMembershipError } from "@/lib/membership";
import { assertOk, errorStatus } from "@/lib/loadError";
import type { Connection } from "@/lib/connections";
import {
  SHARE_DOCUMENT_URL,
  UNSHARE_DOCUMENT_URL,
  LIST_DOCUMENT_SHARES_URL,
  SHARE_FOLDER_URL,
  UNSHARE_FOLDER_URL,
  LIST_FOLDER_SHARES_URL,
  type ResourceShare,
} from "@/lib/dataRoom";

export type ResourceType = "document" | "folder";

/** Resultado de compartir: el error es texto propio y apto para mostrar en línea, nunca el crudo del servidor. */
export type ShareActionResult = { ok: true } | { ok: false; error: string };

/** El servidor responde 400 "expires_at debe ser una fecha futura" cuando el vencimiento ya pasó; el resto no es algo que la persona pueda corregir. */
export function shareErrorMessage(status: number, serverError: unknown): string {
  if (status === 400 && typeof serverError === "string" && serverError.includes("fecha futura")) {
    return "Elige una fecha posterior a este momento.";
  }
  return "No se pudo guardar el cambio. Inténtalo de nuevo.";
}

const ENDPOINTS: Record<ResourceType, { share: string; unshare: string; list: string; idKey: "document_id" | "folder_id" }> = {
  document: { share: SHARE_DOCUMENT_URL, unshare: UNSHARE_DOCUMENT_URL, list: LIST_DOCUMENT_SHARES_URL, idKey: "document_id" },
  folder: { share: SHARE_FOLDER_URL, unshare: UNSHARE_FOLDER_URL, list: LIST_FOLDER_SHARES_URL, idKey: "folder_id" },
};

// Compartir granular por fondo (con vencimiento opcional) — mismo patrón que
// share-financial-report/unshare-financial-report/list-financial-report-shares
// en ReportEditor.tsx, generalizado a documentos y carpetas (dos familias de
// endpoints separadas del lado backend, ver plan). Se pide bajo demanda al
// abrir ShareDialog, no en cada carga de la fila (list-documents ya trae
// shared_connection_count para el badge, alcanza sin este fetch).
export function useResourceShares(companyId: string | null, resourceType: ResourceType) {
  const [shares, setShares] = useState<ResourceShare[]>([]);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ status: number | null } | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  // Un solo envío por decisión: sharingId llega recién en el siguiente render, así que un doble clic rápido entraba dos veces.
  const inFlight = useRef(false);
  const endpoints = ENDPOINTS[resourceType];
  const queryClient = useQueryClient();
  // useAllDocumentShares (Gestión de Accesos + badge de "compartida" en
  // FolderRow) vive en react-query bajo esta queryKey — este hook es un
  // useState aparte, sin invalidar esto acá quedan desactualizados hasta
  // que esa query se refresque por su cuenta (foco de ventana, etc).
  // Los rótulos de compartido de cada fila y el resumen "N compartidos" salen de list-documents (shared_connection_count y
  // shared_via_folder): compartir o dejar de compartir también los deja viejos, así que esa query se invalida junto con la otra.
  const invalidateAllShares = () => {
    void queryClient.invalidateQueries({ queryKey: ["data-room-documents", companyId] });
    return queryClient.invalidateQueries({ queryKey: ["data-room-all-shares", companyId] });
  };

  // `silent`: recarga tras compartir o cambiar el vencimiento sin reemplazar la lista por el spinner (se perdía el foco).
  const load = async (resourceId: string, options?: { silent?: boolean }) => {
    if (!companyId) return;
    if (!options?.silent) setLoading(true);
    setFailure(null);
    try {
      const res = await fetch(
        `${endpoints.list}?company_id=${encodeURIComponent(companyId)}&${endpoints.idKey}=${encodeURIComponent(resourceId)}`,
        { credentials: "include" }
      );
      assertOk(res); // un fallo no es "no está compartido con nadie"
      const data = await res.json();
      setShares(Array.isArray(data?.shares) ? data.shares : []);
    } catch (err) {
      setShares([]);
      setFailure({ status: errorStatus(err) });
    } finally {
      setLoading(false);
    }
  };

  const isShared = (connectionId: string) => shares.some((s) => s.connection_id === connectionId && !s.is_expired);

  const shareWith = async (resourceId: string, connection: Connection, expiresAt: string | null): Promise<ShareActionResult> => {
    if (!companyId) return { ok: false, error: shareErrorMessage(0, null) };
    if (inFlight.current) return { ok: false, error: "" }; // duplicado de un envío en curso: se ignora sin mensaje
    inFlight.current = true;
    setSharingId(connection.connection_id);
    try {
      const res = await fetch(endpoints.share, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: companyId,
          [endpoints.idKey]: resourceId,
          connection_id: connection.connection_id,
          expires_at: expiresAt,
        }),
      });
      // 400, 409 y 5xx se explican en línea con texto propio, sin el mensaje crudo del servidor; 401, 403 y 429 los maneja handleMembershipError.
      const explainInline = res.status === 400 || res.status === 409 || res.status >= 500;
      if (!explainInline && (await handleMembershipError(res))) return { ok: false, error: "" };
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        return { ok: false, error: shareErrorMessage(res.status, data?.error) };
      }
      toast.success(`Compartido con ${connection.counterpart_name}`);
      await load(resourceId, { silent: true });
      invalidateAllShares();
      return { ok: true };
    } catch {
      return { ok: false, error: shareErrorMessage(0, null) };
    } finally {
      inFlight.current = false;
      setSharingId(null);
    }
  };

  // `stillVisible`: el documento sigue a la vista de ese fondo por una carpeta o por "todos los fondos": el aviso no promete que dejó de verlo.
  const unshareWith = async (resourceId: string, connection: Connection, options?: { stillVisible?: boolean }) => {
    if (!companyId) return;
    if (inFlight.current) return;
    inFlight.current = true;
    setSharingId(connection.connection_id);
    try {
      const res = await fetch(endpoints.unshare, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId, [endpoints.idKey]: resourceId, connection_id: connection.connection_id }),
      });
      if (await handleMembershipError(res)) return;
      if (!res.ok) {
        toast.error("No se pudo dejar de compartir");
        return;
      }
      toast.success(
        options?.stillVisible
          ? `Quitaste el acceso directo de ${connection.counterpart_name}. Lo sigue viendo por otra vía.`
          : `Ya no se comparte con ${connection.counterpart_name}`,
      );
      await load(resourceId, { silent: true });
      invalidateAllShares();
    } catch {
      toast.error("No se pudo dejar de compartir");
    } finally {
      inFlight.current = false;
      setSharingId(null);
    }
  };

  return { shares, loading, isError: !!failure, errorStatus: failure?.status ?? null, sharingId, load, isShared, shareWith, unshareWith };
}
