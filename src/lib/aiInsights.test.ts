import { afterEach, describe, expect, it, vi } from "vitest";
import { handleAiError } from "@/lib/aiInsights";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

afterEach(() => vi.unstubAllGlobals());

describe("handleAiError", () => {
  it("un 401 lleva a /login conservando la ruta actual en ?next=", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { pathname: "/reporting", search: "?q=algo", assign });
    await handleAiError(new Response("{}", { status: 401 }), "falló");
    expect(assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/reporting?q=algo")}`);
  });
});
