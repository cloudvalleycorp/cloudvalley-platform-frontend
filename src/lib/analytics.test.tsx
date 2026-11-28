import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AnalyticsSession } from "@/components/AnalyticsSession";
import { __resetAnalyticsForTests, identifyUser, resetAnalytics, sanitizeEvent, sectionPattern, track } from "@/lib/analytics";

const ph = vi.hoisted(() => ({ init: vi.fn(), identify: vi.fn(), capture: vi.fn(), reset: vi.fn() }));
vi.mock("posthog-js/dist/module.no-external", () => ({ default: ph }));
const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));

const ana = { userId: "u1", role: "user", orgType: "startup" as const, orgId: "c1", isOwner: true };
const onHost = (hostname: string) => vi.stubGlobal("location", { ...window.location, hostname });
const enable = () => {
  vi.stubEnv("VITE_POSTHOG_KEY", "phc_test");
  onHost("platform.cloudvalley.vc");
};

beforeEach(() => {
  vi.clearAllMocks();
  __resetAnalyticsForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("analytics: activación", () => {
  it.each([
    ["sin clave", "", "platform.cloudvalley.vc"],
    ["en local", "phc_test", "localhost"],
    ["en una vista previa", "phc_test", "cloudvalley-platform.vercel.app"],
  ])("%s no se inicializa ni envía nada", (_n, key, host) => {
    vi.stubEnv("VITE_POSTHOG_KEY", key);
    onHost(host);
    identifyUser(ana);
    track("report_created");
    resetAnalytics();
    expect(ph.init).not.toHaveBeenCalled();
    expect(ph.identify).not.toHaveBeenCalled();
    expect(ph.capture).not.toHaveBeenCalled();
  });

  it("en producción se inicializa sin autocaptura, grabación, scripts remotos ni almacenamiento", () => {
    enable();
    identifyUser(ana);
    expect(ph.init).toHaveBeenCalledTimes(1);
    expect(ph.init.mock.calls[0][0]).toBe("phc_test");
    expect(ph.init.mock.calls[0][1]).toMatchObject({
      api_host: "https://us.i.posthog.com", autocapture: false, capture_pageview: false, capture_pageleave: false, disable_session_recording: true,
      enable_heatmaps: false, capture_heatmaps: false, disable_surveys: true, disable_external_dependency_loading: true, advanced_disable_flags: true,
      persistence: "memory", person_profiles: "identified_only",
    });
    expect(ph.identify).toHaveBeenCalledWith("u1", { role: "user", org_type: "startup", org_id: "c1", is_owner: true });
    expect(ph.capture).toHaveBeenCalledWith("session_started", {});
  });

  it("antes de identificar no captura; solo viajan propiedades de la lista blanca", () => {
    enable();
    track("report_created");
    expect(ph.capture).not.toHaveBeenCalled();
    identifyUser(ana);
    ph.capture.mockClear();
    track("data_loaded", { kind: "manual", section: "/dashboard" });
    track("report_shared", { kind: "document" });
    expect(ph.capture.mock.calls).toEqual([["data_loaded", { kind: "manual" }], ["report_shared", {}]]);
  });

  it("si la librería falla, la acción no se ve afectada", () => {
    enable();
    identifyUser(ana);
    ph.capture.mockImplementation(() => {
      throw new Error("x");
    });
    expect(() => track("report_created")).not.toThrow();
  });

  it("reinicia al salir y al cambiar de usuario", () => {
    enable();
    identifyUser(ana);
    identifyUser({ ...ana, userId: "u2" });
    expect(ph.reset).toHaveBeenCalledTimes(1);
    resetAnalytics();
    expect(ph.reset).toHaveBeenCalledTimes(2);
    ph.capture.mockClear();
    track("report_created");
    expect(ph.capture).not.toHaveBeenCalled();
  });
});

describe("analytics: before_send", () => {
  it("quita URL, referrer, título, datos de persona no permitidos y eventos fuera de la lista", () => {
    const out = sanitizeEvent({
      event: "section_viewed",
      properties: {
        token: "phc", distinct_id: "u1", section: "/companies/:company_id", $current_url: "https://x/companies/abc?token=1", $pathname: "/companies/abc",
        $referrer: "https://r", $referring_domain: "r", $title: "Acme", $host: "x", $initial_current_url: "https://x", email: "a@b.co",
        $set: { role: "user", email: "a@b.co", $current_url: "https://x" },
      },
      $set: { org_id: "c1", name: "Ana" },
      $set_once: { $initial_current_url: "https://x" },
    });
    expect(out).toEqual({
      event: "section_viewed",
      properties: { token: "phc", distinct_id: "u1", section: "/companies/:company_id", $set: { role: "user" } },
      $set: { org_id: "c1" },
    });
    expect(sanitizeEvent({ event: "$pageview", properties: {} })).toBeNull();
    expect(sanitizeEvent({ event: "$web_vitals", properties: {} })).toBeNull();
    expect(sanitizeEvent(null)).toBeNull();
  });

  it("la sección es el patrón, nunca la ruta real", () => {
    expect(sectionPattern("/companies/abc123")).toBe("/companies/:company_id");
    expect(sectionPattern("/Reporting/r1/")).toBe("/reporting/:reportId");
    expect(sectionPattern("/admin/users")).toBe("/admin/users");
    expect(sectionPattern("/invitacion-fondo")).toBeNull();
    expect(sectionPattern("/cualquier/cosa")).toBeNull();
  });
});

describe("AnalyticsSession", () => {
  const ui = () => (
    <MemoryRouter initialEntries={["/companies/abc123?token=s"]}>
      <AnalyticsSession />
    </MemoryRouter>
  );

  it("identifica con el id interno, informa el patrón de la sección y reinicia al salir", async () => {
    enable();
    auth.v = { user: { id: "x" }, loading: false, user_id: "u9", role: "investor", fund_id: "f1", company_id: null, is_owner: false, legal: undefined };
    const view = render(ui());
    await waitFor(() => expect(ph.capture).toHaveBeenCalledWith("section_viewed", { section: "/companies/:company_id" }));
    expect(ph.identify).toHaveBeenCalledWith("u9", { role: "investor", org_type: "fund", org_id: "f1", is_owner: false });
    expect(JSON.stringify([ph.identify.mock.calls, ph.capture.mock.calls])).not.toContain("abc123");
    auth.v = { user: null, loading: false, user_id: null, role: null };
    view.rerender(ui());
    expect(ph.reset).toHaveBeenCalled();
  });

  it("sin sesión o con la compuerta legal abierta no identifica ni captura", () => {
    enable();
    auth.v = { user: { id: "x" }, loading: false, user_id: "u9", role: "user", company_id: "c1", legal: { mode: "required", pending: [{ key: "terms" }] } };
    render(ui());
    expect(ph.identify).not.toHaveBeenCalled();
    expect(ph.capture).not.toHaveBeenCalled();
  });
});
