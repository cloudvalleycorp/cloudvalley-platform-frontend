import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { StartupProfileOverview, type StartupProfileFields } from "@/components/investor/StartupProfileOverview";

const empty: StartupProfileFields = {
  stage: null, industry: null, business_model: null, vertical: null, website_url: null, website: null, linkedin_url: null,
  target_raise_usd: null, cohort_number: null, cohort_year: null,
};
const full: StartupProfileFields = {
  ...empty, stage: "seed", industry: "Fintech", business_model: "saas_b2b", vertical: "Pagos B2B",
  website_url: "https://acme.com/", website: "http://viejo.com", linkedin_url: "https://linkedin.com/company/acme", target_raise_usd: 1500000, cohort_number: 3, cohort_year: 2026,
};
const renderIt = (profile: StartupProfileFields, extra: Partial<Parameters<typeof StartupProfileOverview>[0]> = {}) =>
  render(<StartupProfileOverview profile={profile} startupName="Acme" lastDataPeriod={null} lastUpdateAt={null} sharedLoading={false} {...extra} />);

describe("Ficha de startup para el fondo: Overview (F.1)", () => {
  it("el modelo de negocio del catálogo se ve como en la configuración de la startup (FND-36)", () => {
    renderIt({ ...full, business_model: "saas" });
    expect(screen.getByText("SaaS")).toBeInTheDocument();
  });

  it("muestra etapa, industria, modelo, vertical, sitio público y LinkedIn", () => {
    renderIt(full);
    expect(screen.getByText("Seed")).toBeInTheDocument();
    expect(screen.getByText("Fintech")).toBeInTheDocument();
    expect(screen.getByText("saas b2b")).toBeInTheDocument();
    expect(screen.getByText("Pagos B2B")).toBeInTheDocument();
    const site = screen.getByRole("link", { name: /acme\.com/ });
    expect(site).toHaveAttribute("href", "https://acme.com/");
    expect(site).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: /Perfil de LinkedIn/ })).toHaveAttribute("href", "https://linkedin.com/company/acme");
    expect(screen.queryByText("La startup todavía no completó su perfil.")).not.toBeInTheDocument();
    expect(screen.getByText("USD 1.500.000")).toBeInTheDocument();
  });

  it("usa el sitio legado solo si falta website_url", () => {
    renderIt({ ...full, website_url: null });
    expect(screen.getByRole("link", { name: /viejo\.com/ })).toHaveAttribute("href", "http://viejo.com");
  });

  it("un enlace que no es http(s) no se renderiza como enlace", () => {
    renderIt({ ...full, website_url: "javascript:alert(1)", website: null, linkedin_url: "ftp://x" });
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("omite los campos vacíos (sin guiones) y dice que el perfil está incompleto", () => {
    renderIt({ ...empty, industry: "Fintech" });
    expect(screen.getByText("La startup todavía no completó su perfil.")).toBeInTheDocument();
    expect(screen.queryByText("—")).not.toBeInTheDocument();
    expect(screen.queryByText("Etapa")).not.toBeInTheDocument();
    expect(screen.getByText("Industria")).toBeInTheDocument();
  });

  it("sin nada compartido lo dice", () => {
    renderIt(full);
    expect(screen.getByText("Todavía no compartió nada.")).toBeInTheDocument();
  });

  it("con datos muestra el último dato publicado y el último update recibido", () => {
    renderIt(full, { lastDataPeriod: "2025-09", lastUpdateAt: "2026-10-15T12:00:00Z" });
    expect(screen.getByText("Último dato publicado").nextSibling).toHaveTextContent("septiembre 2025");
    expect(screen.getByText("Último update recibido").nextSibling).toHaveTextContent("15 de octubre de 2026");
  });

  it("mientras carga no afirma que no compartió nada", () => {
    renderIt(full, { sharedLoading: true });
    expect(screen.queryByText("Todavía no compartió nada.")).not.toBeInTheDocument();
  });

  it("con un 500 en las lecturas no afirma que no compartió nada y ofrece Reintentar", () => {
    const onRetry = vi.fn();
    renderIt(full, { metricsFailed: true, updatesFailed: true, errorStatus: 500, onRetry });
    expect(screen.queryByText("Todavía no compartió nada.")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar lo que compartió.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("con un 403 dice que no tiene acceso, sin Reintentar ni 'no compartió nada'", () => {
    renderIt(full, { noAccess: true, metricsFailed: true, errorStatus: 403 });
    expect(screen.queryByText("Todavía no compartió nada.")).not.toBeInTheDocument();
    expect(screen.getByText("No tienes acceso a esta información.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("si falla solo una lectura no dice 'Sin datos publicados' de lo que no pudo leer", () => {
    renderIt(full, { lastUpdateAt: "2026-10-15T12:00:00Z", metricsFailed: true });
    expect(screen.getByText("Último dato publicado").nextSibling).toHaveTextContent("No pudimos cargarlo");
    expect(screen.queryByText("Sin datos publicados")).not.toBeInTheDocument();
    expect(screen.getByText("Último update recibido").nextSibling).toHaveTextContent("15 de octubre de 2026");
  });

  it("nunca muestra plan, pagador, notas internas ni 'demo'", () => {
    renderIt(full, { lastDataPeriod: "2026-09", lastUpdateAt: "2026-10-15T12:00:00Z" });
    expect(document.body.textContent).not.toMatch(/plan|pagador|notas internas|demo|readiness/i);
  });
});
