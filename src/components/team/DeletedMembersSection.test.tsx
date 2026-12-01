import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeletedMembersSection } from "@/components/team/DeletedMembersSection";

let calls: { url: string; method: string; body: unknown }[] = [];
let list: () => Response;
let post: () => Response;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const member = { user_id: "u1", email: "ana@example.test", full_name: "Ana", purge_after: "2026-12-20T12:00:00Z" };

beforeEach(() => {
  calls = [];
  list = () => json({ users: [], deleted_members: [member] });
  post = () => json({ revoked: true, already_revoked: false });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const method = init?.method ?? "GET";
    calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
    return method === "POST" ? post() : list();
  });
});

describe("DeletedMembersSection", () => {
  it("muestra la cuenta eliminada con su fecha límite", async () => {
    render(<DeletedMembersSection audience="startup" />);
    expect(await screen.findByRole("heading", { name: "Cuentas eliminadas" })).toBeInTheDocument();
    expect(screen.getByText(/Puede recuperarla hasta el 20 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.getByText(/vuelven a tu startup, salvo que les quites el acceso/)).toBeInTheDocument();
  });

  it("sin cuentas eliminadas (o para quien no puede verlas) no muestra nada", async () => {
    list = () => json({ users: [] });
    const { container } = render(<DeletedMembersSection audience="startup" />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
  });

  it("quitar el acceso pide confirmación, manda solo el user_id y vuelve a leer la lista", async () => {
    render(<DeletedMembersSection audience="fund" />);
    fireEvent.click(await screen.findByRole("button", { name: "Quitar el acceso a Ana" }));
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    expect(screen.getByText(/podrá recuperar su cuenta, pero sin tu fondo/)).toBeInTheDocument();
    list = () => json({ users: [], deleted_members: [] });
    fireEvent.click(screen.getByRole("button", { name: "Quitar acceso" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Cuentas eliminadas" })).toBeNull());
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ user_id: "u1" });
  });

  it("un fallo al cargar no se muestra como si no hubiera cuentas", async () => {
    list = () => json({}, 500);
    render(<DeletedMembersSection audience="admin" />);
    expect(await screen.findByRole("button", { name: /Reintentar/ })).toBeInTheDocument();
  });
});
