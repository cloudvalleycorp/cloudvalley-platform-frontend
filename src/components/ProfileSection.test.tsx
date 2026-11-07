import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProfileSection } from "@/components/ProfileSection";

const auth = vi.hoisted(() => ({ role: "user" as string }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, email: "a@x.com", user_id: "u1", role: auth.role, full_name: "Ana", avatar_url: null, role_title: null, linkedin_url: null, refreshSession: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("ProfileSection: copy por perfil", () => {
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
});
