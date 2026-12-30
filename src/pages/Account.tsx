import { Navigate, useLocation } from "react-router-dom";

// /account se fusionó dentro de /settings (mockup aprobado: un solo shell
// de Configuración con Perfil/Startup/Miembros/Integraciones/Privacidad,
// sin pantalla "Mi cuenta" aparte) — ver ProfileSection.tsx. Se mantiene
// como redirect, no 404, por los links/bookmarks viejos. Conserva query y hash.
export default function Account() {
  const { search, hash } = useLocation();
  return <Navigate to={`/settings${search}${hash}`} replace />;
}
