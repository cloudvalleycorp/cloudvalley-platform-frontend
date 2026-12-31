import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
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

globalThis.ResizeObserver =
  globalThis.ResizeObserver ??
  (class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver);

const unconfigured = { configured: false, number_format: null, timezone: null };

describe("RegionalSettingsSection", () => {
  beforeEach(() => {
    api.get.mockReset();
    api.save.mockReset();
    vi.mocked(toast.success).mockClear();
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
    expect(await screen.findByText(/Todavía no configuraste cómo escribes los números/)).toBeInTheDocument();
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
    await screen.findByText(/Pídeselo a la persona que creó la cuenta/);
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
    expect(screen.getByText("Tu navegador indica América/Argentina/Buenos Aires (UTC-3).")).toBeInTheDocument();
    expect(api.save).not.toHaveBeenCalled();
    // La frase puede cortar entre palabras: sin nowrap en su contenedor (desbordaba a 390 px con husos largos).
    const note = screen.getByTestId("browser-zone-note");
    expect(note.className).not.toMatch(/whitespace-nowrap/);
    expect(note.className).toMatch(/break-words/);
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
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Configuración guardada."));
    expect(screen.getAllByText(/Los valores ya cargados no cambian/)).toHaveLength(1);
  });

  it("el aviso de que lo cargado no cambia está visible antes de guardar y tras tocar otro control", async () => {
    api.get.mockResolvedValue(unconfigured);
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    expect(screen.getByText(/Los valores ya cargados no cambian/)).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    expect(screen.getByText(/Los valores ya cargados no cambian/)).toBeVisible();
  });

  it("el texto está en tú y sin guiones largos", async () => {
    api.get.mockResolvedValue(unconfigured);
    const { container } = renderIt();
    await screen.findByText(/Todavía no configuraste/);
    const text = container.textContent ?? "";
    expect(text).not.toContain("Definí ");
    expect(text).toContain("Define cómo se escriben");
    expect(text).toContain("Los números que cargues a partir de ahora se leen con este formato.");
    expect(text).not.toContain("—");
  });

  it("sin cambios lo dice junto al botón Guardar deshabilitado", async () => {
    api.get.mockResolvedValue(unconfigured);
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    expect(screen.getByText("Sin cambios")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });

  it("el combobox busca husos y guarda el nombre IANA", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockResolvedValue({ configured: true, number_format: null, timezone: "America/Argentina/Buenos_Aires" });
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("combobox", { name: /^Huso horario/ }));
    fireEvent.change(screen.getByPlaceholderText("Buscar por ciudad o país"), { target: { value: "buenos aires" } });
    const option = await screen.findByRole("option", { name: /Buenos Aires/ });
    expect(option).toHaveTextContent(/UTC-3/);
    expect(screen.queryByRole("option", { name: /Tokyo/ })).not.toBeInTheDocument();
    fireEvent.click(option);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    // Se envía el nombre IANA (con guion bajo), no la etiqueta legible.
    expect(api.save.mock.calls[0][1].timezone).toMatch(/^America\/(Argentina\/)?Buenos_Aires$/);
  });

  it("el combobox ofrece primero la sugerencia del navegador", async () => {
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
      timeZone: "Asia/Tokyo",
    } as Intl.ResolvedDateTimeFormatOptions);
    api.get.mockResolvedValue(unconfigured);
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("combobox", { name: /^Huso horario/ }));
    const options = await within(await screen.findByRole("listbox")).findAllByRole("option");
    expect(options[0]).toHaveTextContent(/Asia\/Tokyo/);
    expect(screen.getByText("Sugerido por tu navegador")).toBeInTheDocument();
    spy.mockRestore();
  });

  it.each([
    [null, "No pudimos cargar tu configuración. Prueba de nuevo en un momento."],
    [500, "No pudimos cargar tu configuración. Prueba de nuevo en un momento."],
    [403, "Solo el dueño de la startup puede cambiar esto. Pídeselo a quien creó la cuenta."],
    [404, "Esta opción todavía no está disponible."],
  ])("error de carga (status %s) muestra el mensaje por causa, nunca el texto crudo", async (status, expected) => {
    // Red y 5xx se reintentan una vez (con espera de 1 s); 4xx no.
    api.get.mockRejectedValue(new CompanySettingsError("TypeError: Failed to fetch /internal/trace", status));
    renderIt();
    const alert = await screen.findByRole("alert", undefined, { timeout: 4000 });
    expect(alert).toHaveTextContent(expected);
    expect(alert.textContent).not.toMatch(/Failed to fetch|internal/);
    expect(alert.querySelector("svg")).not.toBeNull();
    api.get.mockResolvedValue(unconfigured);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(/Todavía no configuraste/)).toBeInTheDocument();
  });

  it("un 403 plan_read_only al guardar dice que está en solo lectura, no que falte ser el dueño", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockRejectedValue(new CompanySettingsError("x", 403, undefined, "plan_read_only"));
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Tu startup está en solo lectura.");
    expect(alert).not.toHaveTextContent("Solo el dueño");
  });

  it("los formatos salen de NumberFormatChoice, sin pre-marcar y con el mismo texto que las otras pantallas", async () => {
    api.get.mockResolvedValue(unconfigured);
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    expect(screen.getAllByRole("radio").every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    expect(screen.getByText("Punto para miles, coma para decimales")).toBeInTheDocument();
    expect(screen.queryByText("Sugerido")).toBeNull();
  });

  it("la nota del formato corta equilibrada (sin palabra suelta)", async () => {
    api.get.mockResolvedValue(unconfigured);
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    expect(document.getElementById("number-format-note")?.className).toMatch(/text-pretty/);
  });

  it("403 al guardar muestra el mensaje del dueño y no dice que se guardó", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockRejectedValue(new CompanySettingsError("forbidden raw", 403));
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo el dueño de la startup puede cambiar esta configuración.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("5xx y red al guardar muestran el mensaje genérico sin texto crudo", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockRejectedValue(new CompanySettingsError("boom 502 upstream", 502));
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos guardar la configuración. Prueba de nuevo.");
    expect(alert.textContent).not.toMatch(/boom|upstream/);
  });

  it("la moneda base es un buscador ISO con etiqueta arriba, sin desplegable nativo, y guarda una moneda fuera de la lista vieja", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockResolvedValue({ configured: true, number_format: null, timezone: null, base_currency: "JPY" });
    const { container } = renderIt();
    await screen.findByText(/Todavía no configuraste/);
    expect(container.querySelector("select")).toBeNull();
    expect(screen.queryByText("Sin elegir")).not.toBeInTheDocument();
    const box = screen.getByLabelText("Moneda base");
    expect(box).toHaveAttribute("role", "combobox");
    expect(box).toHaveAccessibleName("Moneda base: sin elegir");
    expect(box.className).toContain("w-full"); // mismo ancho que el huso horario
    fireEvent.click(box);
    fireEvent.change(screen.getByPlaceholderText("Buscar por nombre o código"), { target: { value: "yen" } });
    fireEvent.click(await screen.findByRole("option", { name: /\(JPY\)$/ }));
    expect(screen.getByLabelText("Moneda base")).toHaveAccessibleName(/\(JPY\)$/);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith("c1", { base_currency: "JPY" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Configuración guardada."));
  });

  it("un 400 de la moneda base muestra el mensaje del servidor y no dice que se guardó", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockRejectedValue(new CompanySettingsError("La moneda base no es válida.", 400, "base_currency"));
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByLabelText("Moneda base"));
    fireEvent.change(screen.getByPlaceholderText("Buscar por nombre o código"), { target: { value: "KWD" } });
    fireEvent.click(await screen.findByRole("option", { name: /\(KWD\)$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La moneda base no es válida.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("con un huso de un solo país sugiere su moneda primero, sin elegirla sola", async () => {
    api.get.mockResolvedValue({ ...unconfigured, timezone: "America/Argentina/Buenos_Aires" });
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    const box = screen.getByLabelText("Moneda base");
    expect(box).toHaveAccessibleName("Moneda base: sin elegir");
    fireEvent.click(box);
    const group = await screen.findByRole("group", { name: "Sugerida por la región" });
    expect(within(group).getByRole("option")).toHaveTextContent(/\(ARS\)$/);
    expect(api.save).not.toHaveBeenCalled();
  });

  it("400 muestra el mensaje del campo", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockRejectedValue(new CompanySettingsError("El huso horario no es válido.", 400, "timezone"));
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("El huso horario no es válido.");
  });

  it("AUD-503: un 400 no muestra el texto del error, solo el mensaje propio del campo", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockRejectedValue(new CompanySettingsError("TEXTO_CRUDO_DEL_SERVIDOR", 400));
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Algún valor de la configuración no es válido");
    expect(alert).not.toHaveTextContent("TEXTO_CRUDO_DEL_SERVIDOR");
  });

  it("AUD-503: el 401 al guardar dice que la sesión terminó, y el error se borra al editar", async () => {
    api.get.mockResolvedValue(unconfigured);
    api.save.mockRejectedValue(new CompanySettingsError("x", 401));
    renderIt();
    await screen.findByText(/Todavía no configuraste/);
    fireEvent.click(screen.getByRole("radio", { name: /1\.234,56/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tu sesión terminó. Inicia sesión de nuevo.");
    fireEvent.click(screen.getByRole("radio", { name: /1,234\.56/ }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
