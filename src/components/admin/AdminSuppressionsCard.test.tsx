import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdminSuppressionsCard } from "@/components/admin/AdminSuppressionsCard";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ID = "a".repeat(64);
const item = { suppression_id: ID, source: "rejected", reason: "Pidió no recibir más", actor_uid: "u1", created_at: "2026-11-20T10:00:00Z" };
let list: unknown;
let posts: Record<string, unknown>[];
let post: (b: Record<string, unknown>) => Response;

beforeEach(() => {
  vi.clearAllMocks();
  posts = [];
  list = { suppressions: [item], total: 1, next_cursor: null };
  post = () => json({ created: true, removed: true, suppressed: true, suppression: item });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
    if (init?.method === "POST") {
      const b = JSON.parse(String(init.body));
      posts.push(b);
      return post(b);
    }
    return json(list);
  });
});
afterEach(() => vi.restoreAllMocks());

const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AdminSuppressionsCard />
    </QueryClientProvider>,
  );
const reason = (t = "Pedido recibido por el equipo") => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: t } });

describe("/admin/plans: no enviar invitaciones", () => {
  it("lista sin correos, con total, y quita por suppression_id con motivo", async () => {
    renderIt();
    expect(await screen.findByText("Pidió no recibir más")).toBeInTheDocument();
    expect(screen.getByTestId("suppression-total")).toHaveTextContent("Total: 1");
    fireEvent.click(screen.getByRole("button", { name: /Quitar aaaaaaaa de la lista/ }));
    reason();
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(posts[0]).toEqual({ action: "remove_email_suppression", suppression_id: ID, reason: "Pedido recibido por el equipo" }));
  });

  it("agrega un correo con motivo y rechaza un motivo con correo", async () => {
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Agregar correo" }));
    fireEvent.change(screen.getByLabelText("Correo"), { target: { value: "p@x.com" } });
    reason("Lo pidió p@x.com por correo");
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No escribas correos en el motivo.");
    expect(posts).toHaveLength(0);
    reason();
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() => expect(posts[0]).toEqual({ action: "add_email_suppression", email: "p@x.com", reason: "Pedido recibido por el equipo" }));
  });

  it("consulta un correo", async () => {
    post = () => json({ suppressed: false, suppression: null });
    renderIt();
    fireEvent.change(await screen.findByLabelText("Consultar un correo"), { target: { value: "q@x.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Consultar" }));
    expect(await screen.findByText("Ese correo no está en la lista.")).toBeInTheDocument();
    expect(posts[0]).toEqual({ action: "check_email_suppression", email: "q@x.com" });
  });

  it("un backend sin la lista no rompe; un error ofrece reintentar", async () => {
    list = {};
    const a = renderIt();
    expect(await screen.findByText("El servidor todavía no ofrece esta lista.")).toBeInTheDocument();
    a.unmount();
    vi.mocked(fetch).mockImplementation(async () => json({}, 403)); // 4xx: sin reintentos automáticos
    renderIt();
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});
