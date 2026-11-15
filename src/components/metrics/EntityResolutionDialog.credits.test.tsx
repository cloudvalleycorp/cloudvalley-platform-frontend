import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createContext, useContext } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { EntityResolutionDialog } from "./EntityResolutionDialog";

// S-D5: el aviso de créditos de IA agotados usa la salida del rol de quien mira (igual que usePlatformAgent), no la del dueño.
const auth = vi.hoisted(() => ({ v: { role: "user", is_owner: false } as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v, useOptionalAuth: () => auth.v }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// Radix Select no se puede operar en jsdom: se reemplaza por botones que eligen el valor.
vi.mock("@/components/ui/select", () => {
  const Ctx = createContext<(v: string) => void>(() => {});
  return {
    Select: ({ onValueChange, children }: { onValueChange: (v: string) => void; children: React.ReactNode }) => <Ctx.Provider value={onValueChange}>{children}</Ctx.Provider>,
    SelectTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    SelectValue: () => null,
    SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => {
      const pick = useContext(Ctx);
      return <button type="button" onClick={() => pick(value)}>{children}</button>;
    },
  };
});

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(toast.error).mockReset();
  const body = { error: "Sin créditos", code: "credits_exhausted" };
  const res = { ok: false, status: 403, json: async () => body, clone: () => res };
  fetchMock.mockResolvedValue(res);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const propose = async () => {
  render(
    <EntityResolutionDialog
      open
      onOpenChange={() => {}}
      companyId="c1"
      connectionId="k1"
      fields={[{ column: "Cliente", field_key: "cliente", value_type: "text" } as never]}
      onResolved={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Cliente (cliente)" }));
  fireEvent.click(screen.getByRole("button", { name: "Proponer" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalled());
  return String(vi.mocked(toast.error).mock.calls[0][0]);
};

describe("Resolver entidades: créditos de IA agotados según el rol (S-D5)", () => {
  it("a un miembro que no es dueño le dice que el cupo lo gestiona el dueño", async () => {
    auth.v = { role: "user", is_owner: false };
    const msg = await propose();
    expect(msg).toContain("Se agotaron los créditos de IA del mes.");
    expect(msg).toContain("El cupo lo gestiona el dueño de la startup.");
    expect(msg).not.toContain("team@cloudvalley.vc");
  });

  it("al dueño le ofrece el contacto para ampliar el cupo", async () => {
    auth.v = { role: "user", is_owner: true };
    const msg = await propose();
    expect(msg).toContain("team@cloudvalley.vc");
  });

  it("al admin le indica dónde se ajusta el tope", async () => {
    auth.v = { role: "admin", is_owner: false };
    const msg = await propose();
    expect(msg).toContain("Planes y datos");
  });
});
