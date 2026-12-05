import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProfileSection } from "@/components/ProfileSection";

const auth = vi.hoisted(() => ({ role: "user" as string, company_id: "c1" as string | null, fund_id: "f1" as string | null }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, email: "a@x.com", user_id: "u1", role: auth.role, company_id: auth.company_id, fund_id: auth.fund_id, full_name: "Ana", avatar_url: null, role_title: null, linkedin_url: null, refreshSession: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("ProfileSection: copy por perfil", () => {
  beforeEach(() => {
    auth.company_id = "c1";
    auth.fund_id = "f1";
  });
  it("el inversor no lee 'lista de miembros de tu startup'", () => {
    auth.role = "investor";
    render(<ProfileSection />);
    expect(document.body.textContent).not.toMatch(/miembros de tu startup/);
    expect(document.body.textContent).toMatch(/miembros de tu fondo/);
  });
  it("la startup sigue leyendo su propia lista", () => {
    auth.role = "user";
    render(<ProfileSection />);
    expect(document.body.textContent).toMatch(/miembros de tu startup/);
  });
  it("el admin no lee 'miembros de tu startup' (B8-08)", () => {
    auth.role = "admin";
    render(<ProfileSection />);
    expect(document.body.textContent).not.toMatch(/miembros de tu (startup|fondo)/);
  });
  it("una persona founder sin startup lee lo mismo que el admin (misma condición que Settings)", () => {
    auth.role = "user";
    auth.company_id = null;
    render(<ProfileSection />);
    expect(document.body.textContent).not.toMatch(/miembros de tu (startup|fondo)/);
    expect(document.body.textContent).toMatch(/Se ve en el header\. PNG/);
  });
  it("una persona investor sin fondo tampoco lee 'miembros de tu fondo'", () => {
    auth.role = "investor";
    auth.fund_id = null;
    render(<ProfileSection />);
    expect(document.body.textContent).not.toMatch(/miembros de tu (startup|fondo)/);
  });
  it("cada campo del perfil tiene su etiqueta asociada (B8-09)", () => {
    auth.role = "user";
    render(<ProfileSection />);
    expect(screen.getByLabelText("Nombre completo")).toHaveValue("Ana");
    expect(screen.getByLabelText("Rol")).toBeInTheDocument();
    expect(screen.getByLabelText("LinkedIn")).toBeInTheDocument();
  });
});
