import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { AiCreditsIndicator } from "@/components/plan/AiCreditsIndicator";
import { StorageNotice } from "@/components/plan/StorageNotice";
import { StorageMeter } from "@/components/plan/StorageMeter";

let usage: { data: unknown; role: string; isOwner: boolean };
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ ...usage, refetch: () => {} }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", is_owner: true }) }));
const credits = (over: Record<string, unknown>) => ({ ai_credits: { state: "ok", renews_at: "2026-12-01T00:00:00+00:00", ...over } });
beforeEach(() => {
  usage = { data: undefined, role: "user", isOwner: true };
});

describe("AiCreditsIndicator (Asistente y lectura de planillas)", () => {
  it("sin datos del servidor no muestra nada", () => {
    const { container } = render(<AiCreditsIndicator />);
    expect(container).toBeEmptyDOMElement();
  });
  it("muestra lo que queda con barra accesible", () => {
    usage.data = credits({ used: 10, limit: 100, remaining: 90 });
    render(<AiCreditsIndicator />);
    expect(screen.getByTestId("ai-credits-indicator")).toHaveTextContent("Te quedan 90 de 100 consultas de IA este mes.");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "10");
  });
  it("al acercarse al tope avisa en texto y ofrece el correo", () => {
    usage.data = credits({ used: 90, limit: 100, remaining: 10 });
    render(<AiCreditsIndicator />);
    const el = screen.getByTestId("ai-credits-indicator");
    expect(el).toHaveTextContent("Cerca del límite");
    expect(within(el).getByRole("link", { name: "team@cloudvalley.vc" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
  });
  it("agotado: mensaje claro con el contacto", () => {
    usage.data = credits({ state: "exhausted", used: 100, limit: 100, remaining: 0 });
    render(<AiCreditsIndicator />);
    const el = screen.getByTestId("ai-credits-indicator");
    expect(el).toHaveTextContent("Ya usaste tus consultas de IA de este mes. Se renuevan el 1 de diciembre de 2026");
    expect(within(el).getByRole("link", { name: "team@cloudvalley.vc" })).toBeInTheDocument();
  });
  it("no configurado, falla y exento: no inventa nada", () => {
    for (const state of ["not_configured", "check_failed", "exempt"]) {
      usage.data = credits({ state, used: null, limit: null });
      const { container, unmount } = render(<AiCreditsIndicator />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});

describe("Espacio para documentos: medidor y aviso del Data Room", () => {
  const plan = (bytes: number) => ({ limits: { storage_bytes_max: 1024 ** 3 }, usage: { bytes }, storage_state: "ok" as const });
  it("el medidor de Tu plan muestra el texto y la barra", () => {
    render(<StorageMeter plan={plan(1024 ** 3 / 4)} />);
    expect(screen.getByTestId("storage-meter")).toHaveTextContent("Estás usando 256,0 MB de 1,0 GB de espacio para tus documentos.");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuemax", "100");
  });
  it("sin las claves del servidor no hay fila", () => {
    const { container } = render(<StorageMeter plan={{}} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("el aviso del Data Room no aparece por debajo del 80%", () => {
    usage.data = plan(1024 ** 3 / 2);
    const { container } = render(<StorageNotice />);
    expect(container).toBeEmptyDOMElement();
  });
  it("al 80% es discreto: Puedes seguir subiendo", () => {
    usage.data = plan(0.85 * 1024 ** 3);
    render(<StorageNotice />);
    expect(screen.getByTestId("storage-meter")).toHaveTextContent("Puedes seguir subiendo.");
  });
  it("al 100% da el mensaje con salida", () => {
    usage.data = plan(1024 ** 3);
    render(<StorageNotice />);
    const el = screen.getByTestId("storage-meter");
    expect(el).toHaveTextContent("Esta subida supera el espacio de tu plan. Todo lo que ya cargaste sigue disponible. Puedes borrar archivos propios o escribir a team@cloudvalley.vc.");
    expect(within(el).getByRole("link", { name: "team@cloudvalley.vc" })).toBeInTheDocument();
  });
});
