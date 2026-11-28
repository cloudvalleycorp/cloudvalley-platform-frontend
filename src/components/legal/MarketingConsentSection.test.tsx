import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MarketingConsentSection } from "@/components/legal/MarketingConsentSection";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const apply = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  auth.v = { legal: { mode: "required", pending: [], marketing_label: "Quiero recibir novedades.", marketing_opt_in: true }, applyLegalAcceptance: apply };
});
afterEach(() => vi.restoreAllMocks());

describe("Configuración: consentimiento de marketing", () => {
  it("retirarlo manda set_marketing y refleja la respuesta del servidor", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ ok: true, marketing_opt_in: false }));
    render(<MarketingConsentSection />);
    fireEvent.click(screen.getByRole("switch", { name: "Quiero recibir novedades." }));
    await waitFor(() => expect(apply).toHaveBeenCalledWith([], false));
    expect(JSON.parse(String((spy.mock.calls[0][1] as RequestInit).body))).toEqual({ action: "set_marketing", marketing: false, screen: "account" });
  });

  it("si falla no declara éxito y ofrece reintentar", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({}, 503));
    render(<MarketingConsentSection />);
    fireEvent.click(screen.getByRole("switch"));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar el cambio");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });

  it.each([undefined, null, { mode: "off", pending: [] }, { mode: "required", pending: [], marketing_label: null }])("sin etiqueta no se muestra (%j)", (legal) => {
    auth.v = { ...auth.v, legal };
    const { container } = render(<MarketingConsentSection />);
    expect(container).toBeEmptyDOMElement();
  });
});
