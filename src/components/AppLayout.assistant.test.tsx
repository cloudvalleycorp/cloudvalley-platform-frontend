import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "./AppLayout";
import { useOpenAssistant } from "@/contexts/AssistantContext";

const auth = vi.hoisted(() => ({ role: "user" as "user" | "investor" | "admin", company_id: "c1" as string | null, fund_id: null as string | null }));
const panel = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    isOrgViewer: false,
    isAdmin: auth.role === "admin",
    role: auth.role,
    company_id: auth.company_id,
    company_name: "Org",
    fund_id: auth.fund_id,
    fund_name: "Fondo",
    email: "m@x.com",
    full_name: "Mario",
    signOut: vi.fn(),
    portfolio_company_ids: [],
    portfolio_company_names: [],
    avatar_url: null,
  }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
vi.mock("./AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({
  PlatformAgentPanel: (props: { open: boolean; surface: string; uiContext?: { selectedMetricId: string | null } }) => {
    panel(props);
    return props.open ? <div role="dialog" aria-label="panel genérico">{props.surface}</div> : null;
  },
}));
vi.mock("@/components/investor/GlobalSearch", () => ({ GlobalSearch: () => null, useGlobalSearchShortcut: () => {} }));

const renderAt = (path: string, onAssistantOpen?: () => void) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AppLayout onAssistantOpen={onAssistantOpen}>
          <p>contenido</p>
        </AppLayout>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const headerAssistant = () => within(screen.getByRole("banner")).getAllByRole("button", { name: "Asistente" });

describe("AppLayout: el Asistente sale de un solo lugar de la barra superior (FND-28)", () => {
  it.each(["/dashboard", "/roadmap", "/metrics", "/data-room", "/reporting", "/conexiones", "/settings", "/account", "/plan", "/growth-tracker/sheets"])(
    "startup en %s",
    (path) => {
      auth.role = "user";
      auth.company_id = "c1";
      renderAt(path);
      expect(headerAssistant()).toHaveLength(1);
    },
  );

  it.each(["/overview", "/conexiones", "/settings", "/plan"])("fondo en %s", (path) => {
    auth.role = "investor";
    auth.fund_id = "f1";
    renderAt(path);
    expect(headerAssistant()).toHaveLength(1);
  });

  it("admin en una pantalla de admin", () => {
    auth.role = "admin";
    renderAt("/admin/users");
    expect(headerAssistant()).toHaveLength(1);
  });

  it("en Conexiones la startup abre el panel con la superficie de respaldo del rol, sin contexto inventado", () => {
    auth.role = "user";
    auth.company_id = "c1";
    renderAt("/conexiones");
    fireEvent.click(headerAssistant()[0]);
    expect(screen.getByRole("dialog", { name: "panel genérico" })).toHaveTextContent("founder_dashboard");
  });

  it("página con panel propio (reporte): el botón del header abre ese panel y no monta el genérico", () => {
    auth.role = "user";
    auth.company_id = "c1";
    const open = vi.fn();
    renderAt("/reporting/r1", open);
    fireEvent.click(headerAssistant()[0]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "panel genérico" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Asistente" })).toHaveLength(1);
  });
});

describe("AppLayout: el botón Asistente alterna abrir y cerrar (INV-36)", () => {
  it("panel genérico: un segundo toque lo cierra, con aria-expanded y aria-controls", () => {
    auth.role = "user";
    auth.company_id = "c1";
    renderAt("/dashboard");
    const btn = () => headerAssistant()[0];
    expect(btn()).toHaveAttribute("aria-expanded", "false");
    expect(btn()).toHaveAttribute("aria-controls", "asistente-panel");
    fireEvent.click(btn());
    expect(btn()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog", { name: "panel genérico" })).toBeInTheDocument();
    fireEvent.click(btn());
    expect(btn()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog", { name: "panel genérico" })).toBeNull();
  });

  it("página con panel propio: abierto, el botón llama a onAssistantClose y no a onAssistantOpen", () => {
    auth.role = "user";
    auth.company_id = "c1";
    const open = vi.fn();
    const close = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/reporting/r1"]}>
          <AppLayout onAssistantOpen={open} assistantOpen onAssistantClose={close}>
            <p>contenido</p>
          </AppLayout>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(headerAssistant()[0]).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(headerAssistant()[0]);
    expect(close).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });
});

describe("AppLayout: la barra superior queda fuera del contenido que se angosta (INV-36)", () => {
  it("el aviso de plan y la página van dentro de .app-shell-body; la barra no", () => {
    auth.role = "user";
    auth.company_id = "c1";
    renderAt("/dashboard");
    const body = document.querySelector(".app-shell-body");
    expect(body).not.toBeNull();
    expect(body).toContainElement(screen.getByRole("main"));
    expect(body).not.toContainElement(screen.getByRole("banner"));
    expect(document.querySelector(".app-shell")).not.toBeNull();
  });

  it("la barra mide --app-header-h con el borde adentro (h-header), para que el panel empiece justo debajo", () => {
    auth.role = "user";
    auth.company_id = "c1";
    renderAt("/dashboard");
    expect(screen.getByRole("banner").className).toMatch(/\bh-header\b/);
    expect(screen.getByRole("banner").className).not.toMatch(/\bpy-2\b/);
  });
});

describe("AppLayout: la métrica elegida en una ficha llega al Asistente por uiContext", () => {
  function OpenWithMetric() {
    const open = useOpenAssistant();
    return <button onClick={() => open({ selectedMetricId: "m1" })}>abrir con métrica</button>;
  }
  const lastContext = () => (panel.mock.calls.at(-1)?.[0] as { open: boolean; uiContext: { selectedMetricId: string | null } });

  it("se manda mientras el panel está abierto y no queda para la próxima apertura", () => {
    auth.role = "user";
    auth.company_id = "c1";
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/metrics?tab=explorer"]}>
          <AppLayout>
            <OpenWithMetric />
          </AppLayout>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "abrir con métrica" }));
    expect(lastContext().open).toBe(true);
    expect(lastContext().uiContext.selectedMetricId).toBe("m1");
    // Cierra con el botón del header y vuelve a abrir desde ahí: sin métrica pegada.
    fireEvent.click(headerAssistant()[0]);
    fireEvent.click(headerAssistant()[0]);
    expect(lastContext().open).toBe(true);
    expect(lastContext().uiContext.selectedMetricId).toBeNull();
  });

  function OpenAndNavigate() {
    const open = useOpenAssistant();
    const navigate = useNavigate();
    return (
      <>
        <button onClick={() => open({ selectedMetricId: "m1" })}>abrir con métrica</button>
        <button onClick={() => navigate("/metrics?tab=explorer&category=otra&month=2026-10")}>cambiar filtros</button>
        <button onClick={() => navigate("/dashboard")}>cambiar de pantalla</button>
      </>
    );
  }

  it("A3: cambiar solo un filtro de la URL conserva la métrica; cambiar de pantalla la olvida aunque el panel siga abierto", () => {
    auth.role = "user";
    auth.company_id = "c1";
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/metrics?tab=explorer"]}>
          <AppLayout>
            <OpenAndNavigate />
          </AppLayout>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "abrir con métrica" }));
    expect(lastContext().uiContext.selectedMetricId).toBe("m1");
    fireEvent.click(screen.getByRole("button", { name: "cambiar filtros" }));
    expect(lastContext().open).toBe(true);
    expect(lastContext().uiContext.selectedMetricId).toBe("m1");
    fireEvent.click(screen.getByRole("button", { name: "cambiar de pantalla" }));
    expect(lastContext().open).toBe(true);
    expect(lastContext().uiContext.selectedMetricId).toBeNull();
  });
});

describe("AppLayout: el borrador de métrica (metricFields) no se pega entre aperturas ni entre métricas", () => {
  function OpenWithDraft() {
    const open = useOpenAssistant();
    const navigate = useNavigate();
    return (
      <>
        <button onClick={() => open({ metricFields: { metric_id: "mA", name: "Borrador" } })}>abrir con borrador</button>
        <button onClick={() => navigate("/metrics")}>ir al listado</button>
        <button onClick={() => navigate("/metrics/mA")}>ir a la misma</button>
        <button onClick={() => navigate("/metrics/mB")}>ir a otra métrica</button>
      </>
    );
  }
  const lastProps = () => panel.mock.calls.at(-1)?.[0] as { open: boolean; metricFields?: { metric_id?: string } };
  const mountAt = (path: string) => {
    auth.role = "user";
    auth.company_id = "c1";
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <AppLayout>
            <OpenWithDraft />
          </AppLayout>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("cerrar con el botón del encabezado y reabrir no arrastra el borrador", () => {
    mountAt("/metrics/mA");
    fireEvent.click(screen.getByRole("button", { name: "abrir con borrador" }));
    expect(lastProps().metricFields?.metric_id).toBe("mA");
    fireEvent.click(headerAssistant()[0]);
    fireEvent.click(headerAssistant()[0]);
    expect(lastProps().open).toBe(true);
    expect(lastProps().metricFields).toBeUndefined();
  });

  it("pasar de la métrica A a la B con el panel abierto olvida el borrador de A", () => {
    mountAt("/metrics/mA");
    fireEvent.click(screen.getByRole("button", { name: "abrir con borrador" }));
    fireEvent.click(screen.getByRole("button", { name: "ir a otra métrica" }));
    expect(lastProps().open).toBe(true);
    expect(lastProps().metricFields).toBeUndefined();
  });

  it("navegar al listado o a la misma métrica conserva lo recién enviado", () => {
    mountAt("/metrics/mA");
    fireEvent.click(screen.getByRole("button", { name: "abrir con borrador" }));
    fireEvent.click(screen.getByRole("button", { name: "ir al listado" }));
    expect(lastProps().metricFields?.metric_id).toBe("mA");
    fireEvent.click(screen.getByRole("button", { name: "ir a la misma" }));
    expect(lastProps().metricFields?.metric_id).toBe("mA");
  });
});
