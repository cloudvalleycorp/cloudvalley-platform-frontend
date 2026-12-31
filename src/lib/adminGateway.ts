import { toast } from "sonner";
import { redirectToLogin } from "@/lib/navigation";
import { BULK_ERROR_TOAST } from "@/lib/bulkDelete";

/**
 * Texto para un 5xx en acciones que cambian varias cosas a la vez (desactivar, eliminar o reactivar una organización):
 * el servidor pudo aplicar una parte antes de fallar, así que no se afirma que no pasó nada.
 */
export const UNCONFIRMED_CHANGE_MESSAGE =
  "No pudimos confirmar el cambio. Puede haber quedado a medias: revisa el estado en la lista y vuelve a intentarlo.";

type FailureOptions = {
  /** La acción pudo quedar aplicada a medias: ante un 5xx no se dice "No se aplicó ningún cambio". */
  mayBePartial?: boolean;
};

/** Mensaje legible que mandó el servidor en un 5xx (con espacios, no un código), o null. */
async function readableServerMessage(res: Response): Promise<string | null> {
  const body = await res.json().catch(() => null);
  const text = typeof body?.error === "string" ? body.error.trim() : "";
  return text && /\s/.test(text) ? text : null;
}

/** Reports gateway error responses via toast. Returns true if the response was an error. */
export async function handleGatewayError(res: Response, opts?: FailureOptions): Promise<boolean> {
  if (res.status === 401) {
    toast.error("Tu sesión venció. Inicia sesión de nuevo para continuar.");
    redirectToLogin();
    return true;
  }
  if (res.status === 403) {
    toast.error("Tu usuario no tiene permiso para hacer esto. Pídele a otra persona administradora que lo haga.");
    return true;
  }
  if (res.status === 400) {
    try {
      const body = await res.json();
      toast.error(body?.error ?? "Solicitud inválida");
    } catch {
      toast.error("Solicitud inválida");
    }
    return true;
  }
  if (!res.ok && opts?.mayBePartial && res.status >= 500) {
    // Pide revisar la lista: dura lo mismo que los avisos de acciones en bloque.
    toast.error((await readableServerMessage(res)) ?? UNCONFIRMED_CHANGE_MESSAGE, BULK_ERROR_TOAST);
    return true;
  }
  if (!res.ok) {
    toast.error(`El servidor falló (error ${res.status}). No se aplicó ningún cambio: reintenta en unos minutos.`);
    return true;
  }
  return false;
}

/**
 * Para errores que se muestran dentro de un diálogo (prop `error` de FormDialog): devuelve el texto con qué pasó y cómo seguir,
 * o null si la respuesta fue correcta. No usa toast; el diálogo conserva lo escrito y deja reintentar.
 */
export async function gatewayFailureMessage(res: Response, action: string, opts?: FailureOptions): Promise<string | null> {
  if (res.ok) return null;
  if (res.status === 401) {
    redirectToLogin();
    return "Tu sesión venció. Inicia sesión de nuevo para continuar.";
  }
  if (res.status === 403) return `No tienes permiso para ${action}. Pídele a otra persona administradora que lo haga.`;
  if (res.status === 400) {
    const body = await res.json().catch(() => null);
    const detail = typeof body?.error === "string" ? body.error : "los datos no son válidos";
    return `No se pudo ${action}: ${detail}. Revisa los campos y vuelve a intentarlo.`;
  }
  if (opts?.mayBePartial && res.status >= 500) return (await readableServerMessage(res)) ?? UNCONFIRMED_CHANGE_MESSAGE;
  return `No se pudo ${action} porque el servidor falló (error ${res.status}). No se aplicó ningún cambio: reintenta en unos minutos.`;
}

/**
 * Sin respuesta del servidor. Con `mayBePartial` (baja, eliminación o reactivación de organizaciones) el pedido pudo haber llegado:
 * no se afirma que no se hizo, se pide revisar el estado en la lista.
 */
export const GATEWAY_NETWORK_MESSAGE = (action: string, opts?: { mayBePartial?: boolean }) =>
  opts?.mayBePartial
    ? `No pudimos confirmar si se logró ${action}: no hubo conexión con el servidor. Revisa el estado en la lista y vuelve a intentarlo.`
    : `No se pudo ${action} porque no hubo conexión con el servidor. Revisa tu conexión y reintenta.`;
