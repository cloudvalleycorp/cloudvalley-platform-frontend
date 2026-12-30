import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AiCreditsPlansCard } from "@/components/admin/AiCreditsPlansCard";
import { AdminLegalCard } from "@/components/admin/AdminLegalCard";
import { InvitationSettingsCard } from "@/components/admin/InvitationSettingsCard";

const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
afterEach(() => {
  vi.restoreAllMocks();
  nav.redirectToLogin.mockReset();
});

describe("AUD-430: una sesión vencida en una tarjeta lleva a login", () => {
  it("AiCreditsPlansCard con 401 redirige", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({}, 401));
    wrap(<AiCreditsPlansCard />);
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalled());
  });
  it("AdminLegalCard con 401 redirige", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({}, 401));
    wrap(<AdminLegalCard />);
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalled());
  });
  it("con 500 no redirige", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({}, 500));
    wrap(<AdminLegalCard />);
    expect(await screen.findByText("No pudimos cargar los textos legales.", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(nav.redirectToLogin).not.toHaveBeenCalled();
  });
});

describe("AUD-432: versión nueva de los Términos en modo obligatorio", () => {
  it("el diálogo dice cuántas cuentas tendrán que aceptar de nuevo", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ legal: { mode: "required", terms: { version: "1", url: "https://cloudvalley.vc/t" }, counts: { accounts: 42, truncated: false, terms: { version: "1", accepted: 40, pending: 2, by_version: {} } } } }),
    );
    wrap(<AdminLegalCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar los textos legales" }));
    expect(screen.queryByText(/tendrán que aceptar de nuevo/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Versión de Términos y condiciones"), { target: { value: "2" } });
    expect(screen.getByRole("status")).toHaveTextContent("las 42 cuentas activas tendrán que aceptar de nuevo");
  });
});

describe("AUD-441: el grupo de opciones tiene nombre accesible", () => {
  it("el RadioGroup de ajustes de invitación se llama 'Función de invitaciones'", () => {
    wrap(<InvitationSettingsCard />);
    fireEvent.click(screen.getByRole("button", { name: "Editar ajustes de invitación" }));
    expect(screen.getByRole("radiogroup", { name: "Función de invitaciones" })).toBeInTheDocument();
  });
});
