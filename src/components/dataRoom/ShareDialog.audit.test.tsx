import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ShareDialog } from "@/components/dataRoom/ShareDialog";
import { toDateInputValue } from "@/lib/dateInput";

afterEach(() => vi.unstubAllGlobals());

const conn = { connection_id: "k1", counterpart_name: "Fondo Uno", status: "connected" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

function setup(opts: { shares?: unknown[]; connectionsOk?: () => boolean; props?: Partial<React.ComponentProps<typeof ShareDialog>> } = {}) {
  const calls: { url: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === "POST") {
      calls.push({ url: u, body: JSON.parse(String(init.body)) });
      return json({});
    }
    if (u.includes("connections")) return opts.connectionsOk && !opts.connectionsOk() ? json({}, 500) : json({ connections: [conn] });
    return json({ shares: opts.shares ?? [] });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ShareDialog open onOpenChange={() => {}} companyId="c1" resourceType="folder" resourceId="f1" resourceName="Carpeta" {...opts.props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { calls, fetchMock };
}

const activeShare = { connection_id: "k1", expires_at: null, is_expired: false };

describe("ShareDialog: vencimiento (AUD-414, AUD-416)", () => {
  it("el día se lee en hora local, no el día UTC", () => {
    const local = new Date(2027, 0, 15, 23, 59, 59).toISOString();
    expect(toDateInputValue(local)).toBe("2027-01-15");
    expect(toDateInputValue(null)).toBe("");
  });

  it("escribir la fecha no guarda hasta pulsar Guardar vencimiento, y tiene mínimo hoy", async () => {
    const { calls } = setup({ shares: [activeShare] });
    const input = await screen.findByLabelText("Vence");
    expect(input).toHaveAttribute("min");
    fireEvent.change(input, { target: { value: "2099-05-01" } });
    fireEvent.change(input, { target: { value: "2099-05-02" } });
    expect(calls).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Guardar vencimiento" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ connection_id: "k1" });
  });
});

describe("ShareDialog: confirmar antes de dejar de compartir (AUD-417)", () => {
  it("apagar un fondo en una carpeta pide confirmar y no llama antes", async () => {
    const { calls } = setup({ shares: [activeShare] });
    fireEvent.click(await screen.findByRole("switch", { name: "Compartir con Fondo Uno" }));
    expect(calls).toHaveLength(0);
    fireEvent.click(await screen.findByRole("button", { name: "Dejar de compartir" }));
    await waitFor(() => expect(calls).toHaveLength(1));
  });

  it("apagar Todos los fondos conectados pide confirmar", async () => {
    const onTogglePublic = vi.fn();
    setup({ props: { resourceType: "document", isPublic: true, onTogglePublic } });
    fireEvent.click(await screen.findByRole("switch", { name: "Compartir con todos los fondos conectados" }));
    expect(onTogglePublic).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Dejar de compartir" }));
    expect(onTogglePublic).toHaveBeenCalledWith(false);
  });
});

describe("ShareDialog: error de conexiones con reintento (AUD-445)", () => {
  it("ofrece Reintentar y carga al reintentar", async () => {
    let ok = false;
    setup({ connectionsOk: () => ok });
    const retry = await screen.findByRole("button", { name: /Reintentar/ });
    ok = true;
    fireEvent.click(retry);
    expect(await screen.findByRole("switch", { name: "Compartir con Fondo Uno" })).toBeInTheDocument();
  });
});

describe("ShareDialog: la lista no se reemplaza por el spinner al compartir (AUD-415)", () => {
  it("el interruptor sigue montado tras compartir", async () => {
    setup();
    const sw = await screen.findByRole("switch", { name: "Compartir con Fondo Uno" });
    fireEvent.click(sw);
    await waitFor(() => expect(screen.getByRole("switch", { name: "Compartir con Fondo Uno" })).toBe(sw));
  });
});
