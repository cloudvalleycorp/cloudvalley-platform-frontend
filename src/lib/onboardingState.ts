// "Completar después" del onboarding: se recuerda por startup para no volver a forzar la pantalla.
// La fila de configuración del Dashboard sigue visible mientras falten datos (no depende de esto).
const key = (companyId: string) => `cv_onboarding_skipped:${companyId}`;

export function isOnboardingSkipped(companyId: string): boolean {
  try {
    return localStorage.getItem(key(companyId)) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingSkipped(companyId: string) {
  try {
    localStorage.setItem(key(companyId), "1");
  } catch {
    // sin localStorage la pantalla puede volver a ofrecerse; la fila del Dashboard cubre el resto
  }
}
