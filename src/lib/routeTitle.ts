// Título del documento por pantalla (regla 10 de accesibilidad de la navegación).
const TITLES: [RegExp, string][] = [
  [/^\/$/, "Inicio"],
  [/^\/login/, "Ingresar"],
  [/^\/onboarding/, "Bienvenida"],
  [/^\/invitations/, "Invitación"],
  [/^\/invitacion-fondo/, "Invitación del fondo"],
  [/^\/r$/, "Registro"],
  [/^\/dashboard/, "Dashboard"],
  [/^\/roadmap/, "Tareas"],
  [/^\/metrics/, "Métricas"],
  [/^\/growth-tracker\/sheets/, "Fuentes"],
  [/^\/reporting\/[^/]+/, "Reporte"],
  [/^\/reporting/, "Reporting"],
  [/^\/data-room/, "Data Room"],
  [/^\/settings|^\/account/, "Configuración"],
  [/^\/conexiones/, "Conexiones"],
  [/^\/plan/, "Tu plan"],
  [/^\/funds\//, "Perfil del fondo"],
  [/^\/admin\/startup/, "Admin: startup"],
  [/^\/admin\/companies/, "Admin: startups"],
  [/^\/admin\/users/, "Admin: usuarios"],
  [/^\/admin\/funds/, "Admin: fondos"],
  [/^\/admin\/financial-data/, "Admin: planes y datos"],
  [/^\/admin\/plans/, "Admin: ajustes de la plataforma"],
  [/^\/admin\/roadmap/, "Admin: catálogo de tareas"],
  [/^\/admin\/connections/, "Admin: conexiones"],
  [/^\/admin/, "Admin"],
  [/^\/conectar-ia/, "Conectar con CloudValley"],
  [/^\/overview/, "Resumen"],
  [/^\/portfolio/, "Portfolio"],
  [/^\/companies\//, "Startup"],
  [/^\/tasks/, "Tareas"],
  [/^\/requisitos/, "Requisitos"],
];

/**
 * `search` es opcional (retrocompatible). En el founder, la pestaña Explorador y el detalle de una
 * métrica cuelgan de "Valores" en el menú y en el H1, así que el título dice lo mismo.
 */
export function titleForPath(pathname: string, search = ""): string {
  if (/^\/metrics\/[^/]+/.test(pathname)) return "Valores | CloudValley";
  if (/^\/metrics\/?$/.test(pathname) && new URLSearchParams(search).get("tab") === "explorer") {
    return "Valores | CloudValley";
  }
  const hit = TITLES.find(([re]) => re.test(pathname));
  return hit ? `${hit[1]} | CloudValley` : "No encontrada | CloudValley";
}

export function titleWithName(name: string): string {
  return `${name} | CloudValley`;
}
