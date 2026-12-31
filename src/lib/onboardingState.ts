// "Completar después" del onboarding: se recuerda por organización (startup o fondo) para no volver a forzar la pantalla.
// La fila de configuración de la primera pantalla del rol sigue visible mientras falten datos (no depende de esto).
// La clave de startup se conserva tal cual (compatibilidad con lo ya guardado); la del fondo lleva su propio prefijo.
const key = (companyId: string) => `cv_onboarding_skipped:${companyId}`;
const fundKey = (fundId: string) => `cv_onboarding_skipped_fund:${fundId}`;
const fundRowKey = (fundId: string) => `cv_fund_profile_row_dismissed:${fundId}`;
const memberKey = (userId: string) => `cv_member_welcome_dismissed:${userId}`;

// Respaldo en memoria: si localStorage no deja escribir (modo privado, cuota), se recuerda durante la sesión
// para que una redirección no vuelva a forzar la pantalla en bucle.
const memoryFallback = new Set<string>();

function read(k: string): boolean {
  if (memoryFallback.has(k)) return true;
  try {
    return localStorage.getItem(k) === "1";
  } catch {
    return false;
  }
}

function write(k: string) {
  try {
    localStorage.setItem(k, "1");
  } catch {
    memoryFallback.add(k);
  }
}

export const isOnboardingSkipped = (companyId: string) => read(key(companyId));
export const markOnboardingSkipped = (companyId: string) => write(key(companyId));
export const isFundOnboardingSkipped = (fundId: string) => read(fundKey(fundId));
export const markFundOnboardingSkipped = (fundId: string) => write(fundKey(fundId));
/** Tarjeta de bienvenida del miembro (startup o fondo): se recuerda por persona. */
export const isMemberWelcomeDismissed = (userId: string) => read(memberKey(userId));
export const dismissMemberWelcome = (userId: string) => write(memberKey(userId));
/** Fila "Completa el perfil" del Overview del fondo: "Ahora no" la oculta en este navegador. El perfil se sigue editando en Configuración. */
export const isFundProfileRowDismissed = (fundId: string) => read(fundRowKey(fundId));
export const dismissFundProfileRow = (fundId: string) => write(fundRowKey(fundId));
