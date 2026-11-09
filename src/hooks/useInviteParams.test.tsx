import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { INVITE_STORAGE_KEY, clearInviteParams, useInviteParams } from "@/hooks/useInviteParams";

function Probe() {
  const p = useInviteParams();
  const loc = useLocation();
  return (
    <div>
      <span data-testid="p">{JSON.stringify(p)}</span>
      <span data-testid="url">{loc.pathname + loc.search}</span>
    </div>
  );
}
const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Probe />
    </MemoryRouter>
  );

beforeEach(() => sessionStorage.clear());

describe("useInviteParams", () => {
  it("consume el token, lo guarda en sessionStorage y limpia la URL", async () => {
    renderAt("/onboarding?invite=abc123&foo=1");
    expect(JSON.parse(screen.getByTestId("p").textContent!).invite).toBe("abc123");
    await waitFor(() => expect(screen.getByTestId("url").textContent).toBe("/onboarding?foo=1"));
    expect(sessionStorage.getItem(INVITE_STORAGE_KEY)).toContain("abc123");
  });

  it("al recargar (URL limpia) el flujo sigue con el token guardado", () => {
    sessionStorage.setItem(INVITE_STORAGE_KEY, JSON.stringify({ code: "ZXCV", savedAt: Date.now() }));
    renderAt("/onboarding");
    expect(JSON.parse(screen.getByTestId("p").textContent!).code).toBe("ZXCV");
  });

  it("una invitación vencida o descartada no se reutiliza", () => {
    sessionStorage.setItem(INVITE_STORAGE_KEY, JSON.stringify({ code: "OLD", savedAt: Date.now() - 2 * 3600 * 1000 }));
    renderAt("/onboarding");
    expect(JSON.parse(screen.getByTestId("p").textContent!).code).toBeNull();
    sessionStorage.setItem(INVITE_STORAGE_KEY, JSON.stringify({ code: "X", savedAt: Date.now() }));
    clearInviteParams();
    expect(sessionStorage.getItem(INVITE_STORAGE_KEY)).toBeNull();
  });
});
