import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.hoisted(() => vi.fn());
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: redirect }));

import { createFundInvitations, previewFundInvitation } from "@/lib/fundInvitations";
import { createFundCohort } from "@/lib/fundCohorts";

describe("fundInvitations: sesión vencida (AUD-540)", () => {
  beforeEach(() => {
    redirect.mockClear();
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 401 }))));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("un 401 en una acción autenticada lleva a login", async () => {
    const r = await createFundInvitations(["a@b.c"]);
    expect(r.ok).toBe(false);
    expect(redirect).toHaveBeenCalledTimes(1);
    await createFundCohort("Batch");
    expect(redirect).toHaveBeenCalledTimes(2);
  });

  it("un 401 en el paso público con token no redirige", async () => {
    await previewFundInvitation("T".repeat(43));
    expect(redirect).not.toHaveBeenCalled();
  });
});
