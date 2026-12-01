import { API_BASE_URL } from "@/lib/apiConfig";

// POST /manage-users {action: "export_contacts"} (ADR-0036). Solo admin: lo decide el servidor, que además valida, limita y registra.

export type ContactRole = "all" | "user" | "investor" | "admin";
export const CONTACT_ROLES: { value: ContactRole; label: string }[] = [
  { value: "all", label: "Todos los roles" },
  { value: "user", label: "Startups" },
  { value: "investor", label: "Fondos" },
  { value: "admin", label: "Admin" },
];

export type ContactsExportResult =
  | { ok: true; count: number; filename: string; csv: string }
  | { ok: false; status: number; message: string };

const MESSAGES: Record<string, string> = {
  no_contacts: "Ninguna persona cumple esas condiciones. Cambia el tipo de envío, el rol o la selección.",
  recent_login_required: "Por seguridad, cierra sesión, vuelve a entrar con el enlace de tu correo y repite la descarga.",
  rate_limited: "Hiciste muchas exportaciones. Prueba de nuevo más tarde.",
  reason_required: "El motivo es obligatorio: entre 10 y 500 caracteres.",
  temporarily_unavailable: "No pudimos preparar el archivo. Prueba de nuevo.",
};

function failure(status: number, code: string | null): ContactsExportResult {
  if (code && MESSAGES[code]) return { ok: false, status, message: MESSAGES[code] };
  if (status === 401) return { ok: false, status, message: "Tu sesión venció. Ingresa de nuevo." };
  if (status === 403) return { ok: false, status, message: "Solo un admin puede exportar contactos." };
  return { ok: false, status, message: "No pudimos preparar el archivo. Prueba de nuevo." };
}

export async function exportContacts(input: { onlyNews: boolean; role: ContactRole; reason: string; userIds: string[] | null }): Promise<ContactsExportResult> {
  try {
    const res = await fetch(`${API_BASE_URL}/manage-users`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "export_contacts", only_news: input.onlyNews, role: input.role, reason: input.reason, ...(input.userIds ? { user_ids: input.userIds } : {}) }),
    });
    const data = (await res.json().catch(() => null)) as { code?: unknown; count?: unknown; filename?: unknown; csv?: unknown } | null;
    // Un 2xx sin archivo no cuenta como éxito.
    if (res.ok && typeof data?.csv === "string" && typeof data.count === "number" && typeof data.filename === "string") {
      return { ok: true, count: data.count, filename: data.filename, csv: data.csv };
    }
    return failure(res.status, typeof data?.code === "string" ? data.code : null);
  } catch {
    return { ok: false, status: 0, message: "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo." };
  }
}

/** Descarga el CSV en el navegador. El BOM hace que las planillas lean bien los acentos. */
export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
