// Un fallo del servidor al cargar una lista no es lo mismo que una lista vacía: los hooks y las pantallas
// lanzan un HttpError con el estado de la respuesta y la pantalla muestra un aviso con "Reintentar".
export class HttpError extends Error {
  status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.name = "HttpError";
    this.status = status;
  }
}

/** Lanza HttpError si la respuesta no es 2xx. */
export function assertOk(res: Response): void {
  if (!res.ok) throw new HttpError(res.status);
}

/** Estado HTTP de un error de carga, o null si fue de red u otro tipo. */
export function errorStatus(err: unknown): number | null {
  return err instanceof HttpError ? err.status : null;
}

/** Los reintentos automáticos de TanStack Query no sirven con 401, 403 ni 404: el resultado no cambia. */
export function retryUnlessClientError(failureCount: number, err: unknown): boolean {
  const status = errorStatus(err);
  if (status !== null && status >= 400 && status < 500) return false;
  return failureCount < 1;
}
