import { toast } from "sonner";

/** Reports gateway error responses via toast. Returns true if the response was an error. */
export async function handleGatewayError(res: Response): Promise<boolean> {
  if (res.status === 403) {
    toast.error("No autorizado");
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
  if (!res.ok) {
    toast.error(`Error ${res.status}`);
    return true;
  }
  return false;
}

/**
 * Para errores que se muestran dentro de un diálogo (prop `error` de FormDialog): devuelve el texto con qué pasó y cómo seguir,
 * o null si la respuesta fue correcta. No usa toast; el diálogo conserva lo escrito y deja reintentar.
 */
export async function gatewayFailureMessage(res: Response, action: string): Promise<string | null> {
  if (res.ok) return null;
  if (res.status === 403) return `No tienes permiso para ${action}. Pídele a otra persona administradora que lo haga.`;
  if (res.status === 400) {
    const body = await res.json().catch(() => null);
    const detail = typeof body?.error === "string" ? body.error : "los datos no son válidos";
    return `No se pudo ${action}: ${detail}. Revisa los campos y vuelve a intentarlo.`;
  }
  return `No se pudo ${action} porque el servidor falló (error ${res.status}). No se aplicó ningún cambio: reintenta en unos minutos.`;
}

export const GATEWAY_NETWORK_MESSAGE = (action: string) =>
  `No se pudo ${action} porque no hubo conexión con el servidor. Revisa tu conexión y reintenta.`;
