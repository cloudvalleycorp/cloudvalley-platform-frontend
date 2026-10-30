import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RegionalSettingsSection } from "./RegionalSettingsSection";
import { CompanySettingsError } from "@/lib/companySettings";

const auth = vi.hoisted(() => ({ value: { role: "user", company_id: "c1", is_owner: true } as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const api = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/companySettings", async (orig) => {
  const real = await orig<typeof import("@/lib/companySettings")>();
  return { ...real, getCompanySettings: api.get, saveCompanySettings: api.save };
});

const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RegionalSettingsSection />
    </QueryClientProvider>,
  );

const unconfigured = { configured: false, number_format: null, timezone: null };

describe("RegionalSettingsSection", () => {
  beforeEach(() => {
    api.get.mockReset();
    api.save.mockReset();
    auth.value = { role: "user", company_id: "c1", is_owner: true };
  });

  it("mientras carga usa LoadingState", () => {
    api.get.mockReturnValue(new Promise(() => {}));
    renderIt();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("sin configurar lo dice, muestra ambos ejemplos y no bloquea nada", async () => {
    api.get.mockResolvedValue(unconfigured);
    renderIt();
    expect(await screen.findByText(/Todavía no configuraste cómo escribís los números/)).toBeInTheDocument();
    expect(screen.getByText(/1\.234,56/)).toBeInTheDocument();
    expect(screen.getByText(/1,234\.56/)).toBeInTheDocument();
  });

  it("el dueño tiene los controles habilitados", async () => {
    api.get.mockResolvedValue(unconfigured);
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    expect(screen.getByRole("radio", { name: /1\.234,56/ })).toBeEnabled();
    expect(screen.getByRole("radio", { name: /1,234\.56/ })).toBeEnabled();
  });

  it("un miembro los ve deshabilitados con el motivo", async () => {
    auth.value = { role: "user", company_id: "c1", is_owner: false };
    api.get.mockResolvedValue({ configured: true, number_format: "es", timezone: "UTC" });
    renderIt();
    await screen.findByText(/Solo el dueño de la startup puede cambiar esto/);
    expect(screen.getByRole("radio", { name: /1\.234,56/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("la sugerencia de huso no se guarda hasta confirmar", async () => {
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "America/Argentina/Buenos_Aires",
    } as Intl.ResolvedDateTimeFormatOptions);
    api.get.mockResolvedValue(unconfigured);
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    expect(screen.getByText(/America\/Argentina\/Buenos_Aires/)).toBeInTheDocument();
    expect(api.save).not.toHaveBeenCalled();
    api.save.mockResolvedValue({ configured: true, number_format: null, timezone: "America/Argentina/Buenos_Aires" });
    fireEvent.click(screen.getByRole("button", { name: /Usar este huso/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith("c1", { timezone: "America/Argentina/Buenos_Aires" }));
    spy.mockRestore();
  });

  it("guardar llama a saveCompanySettings y avisa que lo cargado no cambia", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockResolvedValue({ configured: true, number_format: "en", timezone: null });
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith("c1", { number_format: "en" }));
    expect(await screen.findByText(/Los valores ya cargados no cambian/)).toBeInTheDocument();
  });

  it("error de red muestra mensaje con reintento", async () => {
    api.get.mockRejectedValueOnce(
      new CompanySettingsError("No pudimos cargar la configuración. Revisá tu conexión y probá de nuevo.", null),
    );
    renderIt();
    expect(await screen.findByText(/Revisá tu conexión/)).toBeInTheDocument();
    api.get.mockResolvedValue(unconfigured);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(/Todavía no configuraste/)).toBeInTheDocument();
  });

  it("403 al guardar muestra su mensaje y no dice que se guardó", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockRejectedValue(new CompanySettingsError("Solo el dueño de la startup puede cambiar esta configuración.", 403));
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo el dueño de la startup puede cambiar esta configuración.");
    expect(screen.queryByText(/Los valores ya cargados no cambian/)).not.toBeInTheDocument();
  });

  it("400 muestra el mensaje del backend", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockRejectedValue(new CompanySettingsError("El huso horario no es válido.", 400, "timezone"));
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("El huso horario no es válido.");
  });
});
