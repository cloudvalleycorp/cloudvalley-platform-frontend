import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let posts: Record<string, unknown>[];

beforeEach(() => {
  vi.clearAllMocks();
  posts = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "POST" && url.includes("manage-users")) {
      posts.push(JSON.parse(String(init.body)));
      return json({ user_id: "u9" }, 201);
    }
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-funds")) return json({ funds: [] });
    return json({ users: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

const open = async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AdminUsers />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click((await screen.findAllByRole("button", { name: /Nuevo usuario/ }))[0]);
  await screen.findByRole("dialog");
};
const dialogInputs = () => ({ email: screen.getByLabelText("Email"), name: screen.getByLabelText("Nombre completo") });

describe("AdminUsers: formato de email al crear (A-02)", () => {
  it("un email sin formato no se envía y el campo explica el error", async () => {
    await open();
    const { email, name } = dialogInputs();
    fireEvent.change(email, { target: { value: "no-es-un-email" } });
    fireEvent.change(name, { target: { value: "Ana Gómez" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Revisá el email: tiene que ser algo como nombre@empresa.com.");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(posts).toHaveLength(0);
    expect(toast.success).not.toHaveBeenCalled();
  });
});
