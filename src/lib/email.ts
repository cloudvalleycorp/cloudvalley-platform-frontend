// Mismo criterio de formato que el backend usa para sus propios chequeos (EMAIL_REGEX en shared/auth_helpers.py):
// algo antes de la arroba, un dominio y un punto. Solo avisa de un error de tipeo; el servidor es quien decide.
const EMAIL_FORMAT = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const EMAIL_FORMAT_MESSAGE = "Revisa el correo: tiene que ser algo como nombre@empresa.com.";

export function isValidEmailFormat(value: string): boolean {
  return EMAIL_FORMAT.test(value.trim());
}
