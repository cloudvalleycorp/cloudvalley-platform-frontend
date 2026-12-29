import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const user = (id: string, role: string, is_active: boolean) => ({
  user_id: id, email: `${id}@x.com`, full_name: `Persona ${id}`, role, is_active,
  company_id: null, company_name: null, fund_id: null, fund_name: null, created_at: null, last_login_at: null,
});
const USERS = [user("ana", "user", true), user("beto", "user", false), user("cora", "investor", true), user("dani", "investor", false)];
let urls: string[];

beforeEach(() => {
  urls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    urls.push(url);
    if (url.includes("list-companies")) return json({ companies: [] });
    if (url.includes("list-funds")) return json({ funds: [] });
    return json({ users: USERS });
  });
});
afterEach(() => vi.restoreAllMocks());

const open = async (search: string) => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[`/admin/users${search}`]}>
        <AdminUsers />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.queryAllByText(/@x\.com|Ningún usuario coincide/).length).toBeGreaterThan(0));
};
const shown = () => ["ana", "beto", "cora", "dani"].filter((id) => screen.queryByText(`${id}@x.com`));

describe("AdminUsers: filtro de estado (ADM-16)", () => {
  it("sin ?status= muestra todos", async () => {
    await open("");
    expect(shown()).toEqual(["ana", "beto", "cora", "dani"]);
  });

  it("?status=active deja solo los activos", async () => {
    await open("?status=active");
    expect(shown()).toEqual(["ana", "cora"]);
  });

  it("?status=inactive deja solo los inactivos", async () => {
    await open("?status=inactive");
    expect(shown()).toEqual(["beto", "dani"]);
  });

  it("convive con el rol", async () => {
    await open("?status=active&role=investor");
    expect(shown()).toEqual(["cora"]);
  });

  it("un ?status= inválido vuelve a todos, avisa y no se manda al servidor", async () => {
    await open("?status=zzz");
    expect(shown()).toEqual(["ana", "beto", "cora", "dani"]);
    expect(urls.every((u) => !u.includes("zzz") && !u.includes("estado"))).toBe(true);
  });

  it("sin resultados ofrece Quitar filtros y vuelve a la lista completa", async () => {
    await open("?status=inactive&role=admin");
    expect(shown()).toEqual([]);
    expect(screen.getByText("Ningún usuario coincide con el filtro.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(await screen.findByText("ana@x.com")).toBeInTheDocument();
    expect(shown()).toEqual(["ana", "beto", "cora", "dani"]);
  });
});
