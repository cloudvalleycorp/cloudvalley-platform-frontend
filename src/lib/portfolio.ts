import type { PortfolioCompanyWithLogo } from "@/contexts/AuthContext";

type SessionPortfolio = {
  portfolio_company_ids?: unknown;
  portfolio_company_names?: unknown;
  portfolio_companies?: unknown;
};

/**
 * Portfolio del fondo tal como lo entrega la sesión. `portfolio_companies` es la lista VIVA (las startups con conexión activa hoy):
 * cuando viene, de ahí salen también los ids y los nombres, para que ninguna pantalla lea una copia vieja del token y las tres listas
 * nunca se contradigan. Los dos arreglos sueltos solo se usan si la lista viva no viene (otros roles o un servidor anterior).
 */
export function portfolioFromSession(data: SessionPortfolio): { ids: string[]; names: string[]; companies: PortfolioCompanyWithLogo[] } {
  if (Array.isArray(data.portfolio_companies)) {
    const companies = data.portfolio_companies as PortfolioCompanyWithLogo[];
    return { ids: companies.map((c) => c.company_id), names: companies.map((c) => c.name ?? ""), companies };
  }
  return {
    ids: Array.isArray(data.portfolio_company_ids) ? (data.portfolio_company_ids as string[]) : [],
    names: Array.isArray(data.portfolio_company_names) ? (data.portfolio_company_names as string[]) : [],
    companies: [],
  };
}
