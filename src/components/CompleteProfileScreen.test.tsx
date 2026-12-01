import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CompleteProfileScreen } from "@/components/CompleteProfileScreen";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user_id: "u1", email: "a@b.com", refreshSession: vi.fn() }) }));

describe("CompleteProfileScreen: prompt de nombre", () => {
  it("da la bienvenida sin signos de exclamación y en trato de tú", () => {
    const { container } = render(<MemoryRouter><CompleteProfileScreen onSkip={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: /^Te damos la bienvenida a\s+CloudValley\s*\.$/ })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[¡!]|Contanos/);
    expect(screen.getByText(/Cuéntanos tu nombre/)).toBeInTheDocument();
  });
});
