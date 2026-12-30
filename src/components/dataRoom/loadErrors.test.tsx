import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { resetLoginRedirectState } from "@/lib/navigation";
import { AccessManagementTab } from "@/components/dataRoom/AccessManagementTab";
import { FolderAnalyticsSheet } from "@/components/dataRoom/FolderAnalyticsSheet";
import { ShareDialog } from "@/components/dataRoom/ShareDialog";

const respond = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
const stub = (impl: () => Response) => {
  const fn = vi.fn(async () => impl());
  vi.stubGlobal("fetch", fn);
  return fn;
};

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
}

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const wrap = (node: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/data-room"]}>
        {node}
        <Where />
      </MemoryRouter>
    </QueryClientProvider>
  );

beforeEach(() => {
  resetLoginRedirectState();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

const WAIT = { timeout: 4000 };
const EMPTY_SHARES = /Todavía no has compartido nada/;
const EMPTY_ACTIVITY = /Todavía no abrieron nada/;
const tab = () => wrap(<AccessManagementTab companyId="c1" documentIdsUnderFolder={() => []} />);
const sheet = (ids = ["d1", "d2"]) => wrap(<FolderAnalyticsSheet open onOpenChange={() => {}} companyId="c1" folderName="Legal" documentIds={ids} />);

describe("Accesos: un fallo de carga no es 'nada compartido'", () => {
  it("con 500 muestra el aviso y Reintentar recupera el vacío real", async () => {
    let ok = false;
    stub(() => (ok ? respond(200, { shares: [] }) : respond(500)));
    tab();
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("No pudimos cargar los accesos.");
    expect(screen.queryByText(EMPTY_SHARES)).not.toBeInTheDocument();
    ok = true;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(EMPTY_SHARES, {}, WAIT)).toBeInTheDocument();
  });

  it("con 403 explica el permiso y no muestra el vacío", async () => {
    stub(() => respond(403));
    tab();
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("no tiene permiso");
    expect(screen.queryByText(EMPTY_SHARES)).not.toBeInTheDocument();
  });

  it("con 401 lleva a /login conservando el destino", async () => {
    const loc = stubLocation("/data-room");
    try {
      stub(() => respond(401));
      tab();
      await waitFor(() => expect(loc.assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/data-room")}`), WAIT);
      expect(loc.assign).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("where").textContent).toBe("/data-room");
      expect(screen.queryByText(EMPTY_SHARES)).not.toBeInTheDocument();
    } finally { loc.restore(); }
  });
});

describe("Actividad de carpeta: un fallo de carga no es 'nadie abrió nada'", () => {
  const zero = { total_opens: 0, total_downloads: 0, by_fund: [], by_person: [] };

  it("si falla uno solo de los documentos muestra el aviso, sin totales parciales, y Reintentar recupera", async () => {
    let calls = 0;
    const fn = stub(() => (++calls === 2 ? respond(500) : respond(200, zero)));
    sheet();
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("No pudimos cargar la actividad de esta carpeta.");
    expect(screen.queryByText(EMPTY_ACTIVITY)).not.toBeInTheDocument();
    expect(screen.queryByText("Aperturas totales")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(EMPTY_ACTIVITY, {}, WAIT)).toBeInTheDocument();
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it("un fallo de red también es error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("red"))));
    sheet();
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("No pudimos cargar la actividad de esta carpeta.");
    expect(screen.queryByText(EMPTY_ACTIVITY)).not.toBeInTheDocument();
  });

  it("con 401 lleva a /login", async () => {
    const loc = stubLocation("/data-room");
    try {
      stub(() => respond(401));
      sheet();
      await waitFor(() => expect(loc.assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/data-room")}`), WAIT);
      expect(loc.assign).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(EMPTY_ACTIVITY)).not.toBeInTheDocument();
    } finally { loc.restore(); }
  });

  it("una carpeta sin documentos sigue mostrando el vacío sin pedir nada", () => {
    const fn = stub(() => respond(500));
    sheet([]);
    expect(screen.getByText(EMPTY_ACTIVITY)).toBeInTheDocument();
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("Compartir: un fallo de carga no es 'no compartido con nadie'", () => {
  const connections = { connections: [{ connection_id: "k1", counterpart_name: "Fondo Demo", status: "connected" }] };
  const route = (shares: () => Response) =>
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("list-connections") ? respond(200, connections) : shares())));
  const dialog = (resourceType: "document" | "folder") =>
    wrap(<ShareDialog open onOpenChange={() => {}} companyId="c1" resourceType={resourceType} resourceId="r1" resourceName="Estatutos" />);
  const fundSwitch = () => screen.queryByRole("switch", { name: "Compartir con Fondo Demo" });

  it.each(["document", "folder"] as const)("%s: con 500 oculta los interruptores y Reintentar los recupera", async (type) => {
    let ok = false;
    route(() => (ok ? respond(200, { shares: [] }) : respond(500)));
    dialog(type);
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("No pudimos cargar con quién está compartido.");
    expect(fundSwitch()).not.toBeInTheDocument();
    ok = true;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(fundSwitch()).toHaveAttribute("aria-checked", "false"), WAIT);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("con 403 explica el permiso sin interruptores", async () => {
    route(() => respond(403));
    dialog("document");
    expect(await screen.findByRole("alert", {}, WAIT)).toHaveTextContent("no tiene permiso");
    expect(fundSwitch()).not.toBeInTheDocument();
  });

  it("con 401 lleva a /login", async () => {
    const loc = stubLocation("/data-room");
    try {
      route(() => respond(401));
      dialog("document");
      await waitFor(() => expect(loc.assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/data-room")}`), WAIT);
      expect(loc.assign).toHaveBeenCalledTimes(1);
      expect(fundSwitch()).not.toBeInTheDocument();
    } finally { loc.restore(); }
  });
});
