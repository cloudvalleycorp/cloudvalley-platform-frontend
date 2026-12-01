import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RestoreAccountScreen } from "@/components/legal/RestoreAccountScreen";

const refreshSession = vi.fn();
const signOut = vi.fn();
const restoreAccount = vi.fn();

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ refreshSession, signOut }) }));
vi.mock("@/lib/dataAccount", async () => {
  const actual = await vi.importActual<typeof import("@/lib/dataAccount")>("@/lib/dataAccount");
  return { ...actual, restoreAccount: () => restoreAccount() };
});

const pending = { deletedAt: "2026-11-20T12:00:00Z", purgeAfter: "2026-12-20T12:00:00Z", connectionsStayDisconnected: false };

describe("RestoreAccountScreen", () => {
  beforeEach(() => {
    refreshSession.mockReset();
    signOut.mockReset();
    restoreAccount.mockReset();
  });

  it("dice cuándo se pidió eliminar y hasta cuándo se puede restaurar, y no entra sola", () => {
    render(<RestoreAccountScreen pending={pending} />);
    expect(screen.getByRole("heading", { name: "Pediste eliminar tu cuenta" })).toBeInTheDocument();
    expect(screen.getByText(/Lo pediste el 20 de noviembre de 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Puedes restaurarla hasta el 20 de diciembre de 2026/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Restaurar mi cuenta" })).toBeInTheDocument();
    expect(restoreAccount).not.toHaveBeenCalled();
  });

  it("avisa que las conexiones siguen desconectadas solo cuando el servidor lo informa", () => {
    const { rerender } = render(<RestoreAccountScreen pending={pending} />);
    expect(screen.queryByText(/conexiones con fondos siguen desconectadas/)).not.toBeInTheDocument();
    rerender(<RestoreAccountScreen pending={{ ...pending, connectionsStayDisconnected: true }} />);
    expect(screen.getByText(/conexiones con fondos siguen desconectadas/)).toBeInTheDocument();
  });

  it("restaura y refresca la sesión", async () => {
    restoreAccount.mockResolvedValue({ ok: true });
    refreshSession.mockResolvedValue(true);
    render(<RestoreAccountScreen pending={pending} />);
    fireEvent.click(screen.getByRole("button", { name: "Restaurar mi cuenta" }));
    await waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1));
  });

  it("si el plazo terminó lo dice y no refresca la sesión", async () => {
    restoreAccount.mockResolvedValue({ ok: false, reason: "expired" });
    render(<RestoreAccountScreen pending={pending} />);
    fireEvent.click(screen.getByRole("button", { name: "Restaurar mi cuenta" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("El plazo para restaurar tu cuenta terminó");
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("permite salir sin restaurar", async () => {
    render(<RestoreAccountScreen pending={pending} />);
    fireEvent.click(screen.getByRole("button", { name: "Salir sin restaurar" }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});
