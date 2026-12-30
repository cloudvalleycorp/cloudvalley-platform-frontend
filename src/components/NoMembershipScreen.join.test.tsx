import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { NoMembershipScreen } from "@/components/NoMembershipScreen";
import { MEMBERSHIP_INTENT_KEY } from "@/pages/Onboarding";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/hooks/useSessionPoll", () => ({ useSessionPoll: () => {} }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let membershipStatus = 201;
const membershipCalls = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u).includes("request-membership"));

const renderJoin = (email = "ana@b.c") =>
  render(
    <MemoryRouter initialEntries={["/dashboard?join=1"]}>
      <NoMembershipScreen role="user" email={email} />
    </MemoryRouter>,
  );
const saveIntent = (over: Record<string, unknown> = {}) =>
  localStorage.setItem(MEMBERSHIP_INTENT_KEY, JSON.stringify({ role: null, email: "ana@b.c", savedAt: Date.now(), intent: { kind: "join", code: "abc123" }, ...over }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  membershipStatus = 201;
  auth.v = { company_id: null, fund_id: null, can_create: null, refreshSession: vi.fn(async () => true) };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    if (String(u).includes("request-membership")) return json({}, membershipStatus);
    if (String(u).includes("list-my-invitations")) return json({ invitations: [] });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

describe("NoMembershipScreen: solicitud de unión", () => {
  it("un fallo no deja el enfriamiento de 1 h: se puede reintentar enseguida", async () => {
    membershipStatus = 500;
    renderJoin();
    fireEvent.change(screen.getByLabelText("Código de acceso"), { target: { value: "ABC123" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar solicitud" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No se pudo enviar la solicitud"));
    expect(localStorage.getItem("cv:join_retry_at:ABC123")).toBeNull();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();
  });

  it("un envío correcto sí marca el enfriamiento", async () => {
    renderJoin();
    fireEvent.change(screen.getByLabelText("Código de acceso"), { target: { value: "ABC123" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar solicitud" }));
    await screen.findByText("Tu solicitud está pendiente");
    expect(localStorage.getItem("cv:join_retry_at:ABC123")).not.toBeNull();
  });
});

describe("NoMembershipScreen: intención guardada antes del enlace de acceso (AUD-285)", () => {
  it("vigente y del mismo correo: envía la solicitud", async () => {
    saveIntent();
    renderJoin();
    await waitFor(() => expect(membershipCalls()).toHaveLength(1));
  });

  it("vencida (más de 1 h): se descarta y no envía nada", async () => {
    saveIntent({ savedAt: Date.now() - 61 * 60 * 1000 });
    renderJoin();
    await screen.findByLabelText("Código de acceso");
    expect(membershipCalls()).toHaveLength(0);
    expect(localStorage.getItem(MEMBERSHIP_INTENT_KEY)).toBeNull();
  });

  it("de otro correo o sin correo (versión anterior): se descarta y no envía nada", async () => {
    saveIntent({ email: "otra@b.c" });
    renderJoin();
    await screen.findByLabelText("Código de acceso");
    expect(membershipCalls()).toHaveLength(0);
    expect(localStorage.getItem(MEMBERSHIP_INTENT_KEY)).toBeNull();
  });
});
