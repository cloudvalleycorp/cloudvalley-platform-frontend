import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));
import { backTargetFromState, originState, consumeNext, loginUrlWithNext, redirectToLogin, resetLoginRedirectState, SESSION_REDIRECT_KEY, SESSION_REDIRECT_BLOCKED_MESSAGE, rememberNext, safeInternalPath, stripSensitiveParams } from "./navigation";

describe("navigation", () => {
  beforeEach(() => {
    sessionStorage.clear();
    resetLoginRedirectState();
  });
  it("solo acepta rutas internas", () => {
    expect(safeInternalPath("/reporting?x=1")).toBe("/reporting?x=1");
    expect(safeInternalPath("//evil.com")).toBeNull();
    expect(safeInternalPath("https://evil.com")).toBeNull();
    expect(safeInternalPath("/a" + String.fromCharCode(92) + "b")).toBeNull();
    expect(safeInternalPath("/login?next=/x")).toBeNull();
    expect(safeInternalPath(null)).toBeNull();
  });
  it("rechaza caracteres de control, espacios, barras codificadas y esquemas (F-04)", () => {
    const bad = ["/" + String.fromCharCode(9) + "/x.com", "/%2F/x.com", "/ /x.com", "/" + String.fromCharCode(92) + "x.com", "/%5Cx.com", "javascript:alert(1)", "", "/" + String.fromCharCode(10) + "/x.com", "/%09/x.com", "/a b"];
    for (const p of bad) expect(safeInternalPath(p)).toBeNull();
    expect(safeInternalPath(undefined)).toBeNull();
  });
  it("sigue aceptando rutas internas con query y codificación normal", () => {
    expect(safeInternalPath("/data-room?doc=a%2Fb&x=1")).toBe("/data-room?doc=a%2Fb&x=1");
    expect(safeInternalPath("/metrics/abc#sec")).toBe("/metrics/abc#sec");
    expect(safeInternalPath("/companies/c%201")).toBeNull();
  });
  it("loginUrlWithNext codifica el destino", () => {
    expect(loginUrlWithNext("/data-room?doc=1")).toBe("/login?next=%2Fdata-room%3Fdoc%3D1");
    expect(loginUrlWithNext("http://x")).toBe("/login");
  });
  it("recuerda y consume el destino una sola vez", () => {
    rememberNext("/metrics/abc");
    expect(consumeNext()).toBe("/metrics/abc");
    expect(consumeNext()).toBeNull();
    rememberNext("https://evil.com");
    expect(consumeNext()).toBeNull();
  });
  it("la analítica no recibe tokens de invitación", () => {
    expect(stripSensitiveParams("https://platform.cloudvalley.vc/onboarding?invite=abc&x=1")).toBe("https://platform.cloudvalley.vc/onboarding?x=1");
    expect(stripSensitiveParams("https://platform.cloudvalley.vc/onboarding?code=ZZ")).toBe("https://platform.cloudvalley.vc/onboarding");
    expect(stripSensitiveParams("https://platform.cloudvalley.vc/invitations?invitation_id=1")).toBe("https://platform.cloudvalley.vc/invitations");
    expect(stripSensitiveParams("/data-room?doc=1")).toBe("/data-room?doc=1");
  });
  it("loginUrlWithNext no lleva tokens de invitación pero sí el resto del destino", () => {
    expect(loginUrlWithNext("/onboarding?invite=secreto&x=1")).toBe("/login?next=" + encodeURIComponent("/onboarding?x=1"));
    expect(loginUrlWithNext("/invitations?invitation_id=7")).toBe("/login?next=" + encodeURIComponent("/invitations?invitation_id=7"));
  });
});

import { pathAllowedForRole, roleHome } from "@/lib/navigation";
describe("destino por rol", () => {
  it("inicio de cada rol", () => {
    expect([roleHome("user"), roleHome("investor"), roleHome("admin")]).toEqual(["/dashboard", "/overview", "/admin"]);
  });
  it("descarta rutas exclusivas de otro rol y deja pasar las compartidas", () => {
    expect(pathAllowedForRole("/overview", "user")).toBe(false);
    expect(pathAllowedForRole("/roadmap", "investor")).toBe(false);
    for (const shared of ["/reporting", "/data-room?doc=1", "/plan"]) {
      expect(pathAllowedForRole(shared, "investor")).toBe(true);
      expect(pathAllowedForRole(shared, "user")).toBe(true);
    }
    expect(pathAllowedForRole("/admin/plans", "user")).toBe(false);
    expect(pathAllowedForRole("/data-room", "user")).toBe(true);
    expect(pathAllowedForRole("/companies/c1", "investor")).toBe(true);
    expect(pathAllowedForRole("/conexiones", "investor")).toBe(true);
  });
});

describe("destino por rol: normalización (H-09)", () => {
  it("mayúsculas, segmentos '.', '..', barras repetidas y escapes no esquivan el filtro", () => {
    for (const p of ["/ADMIN/users", "/Admin", "/./admin/users", "/data-room/../admin", "/admin/", "/%61dmin/users", "/x/../ADMIN"]) {
      expect(pathAllowedForRole(p, "user")).toBe(false);
      expect(pathAllowedForRole(p, "investor")).toBe(false);
    }
    expect(pathAllowedForRole("/ADMIN/users", "admin")).toBe(true);
    expect(pathAllowedForRole("/OVERVIEW", "user")).toBe(false);
    expect(pathAllowedForRole("/Data-Room?doc=1", "investor")).toBe(true);
    expect(pathAllowedForRole("/ROADMAP", "investor")).toBe(false);
    expect(pathAllowedForRole("/Data-Room", "user")).toBe(true);
  });
});

describe("origen de la ficha de una startup (INV-31)", () => {
  it("guarda la pantalla de origen con sus filtros", () => {
    expect(originState({ pathname: "/tasks", search: "?filter=overdue" })).toEqual({ from: "/tasks?filter=overdue" });
  });
  it("vuelve a cada origen conocido con su texto y conserva el search", () => {
    expect(backTargetFromState({ from: "/overview" })).toEqual({ to: "/overview", label: "Volver al Resumen" });
    expect(backTargetFromState({ from: "/reporting?segment=s1" })).toEqual({ to: "/reporting?segment=s1", label: "Volver a Reporting" });
    expect(backTargetFromState({ from: "/tasks" }).label).toBe("Volver a Tareas");
    expect(backTargetFromState({ from: "/data-room" }).label).toBe("Volver a Data Room");
    expect(backTargetFromState({ from: "/conexiones?cohort=x" })).toEqual({ to: "/conexiones?cohort=x", label: "Volver a Conexiones" });
    expect(backTargetFromState({ from: "/portfolio?q=a" })).toEqual({ to: "/portfolio?q=a", label: "Volver al portfolio" });
  });
  it("sin origen o con un origen no interno cae al portfolio", () => {
    const fallback = { to: "/portfolio", label: "Volver al portfolio" };
    expect(backTargetFromState(null)).toEqual(fallback);
    expect(backTargetFromState({})).toEqual(fallback);
    expect(backTargetFromState({ from: "https://evil.com/overview" })).toEqual(fallback);
    expect(backTargetFromState({ from: "//evil.com" })).toEqual(fallback);
    expect(backTargetFromState({ from: "/%2F/overview" })).toEqual(fallback);
    expect(backTargetFromState({ from: 5 })).toEqual(fallback);
    expect(backTargetFromState({ from: "/settings" })).toEqual(fallback);
  });
  it("redirectToLogin no hace nada si ya estás en /login (no pisa el next)", () => {
    const real = window.location;
    const assign = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { pathname: "/login", search: "?next=%2Fdata-room", assign } });
    redirectToLogin();
    expect(assign).not.toHaveBeenCalled();
    Object.defineProperty(window, "location", { configurable: true, value: { pathname: "/data-room", search: "", assign } });
    redirectToLogin();
    expect(assign).toHaveBeenCalledWith("/login?next=%2Fdata-room");
    Object.defineProperty(window, "location", { configurable: true, value: real });
  });
});

describe("sesión vencida: un solo intento (AUD-581, 584, 585)", () => {
  const real = window.location;
  const assign = vi.fn();
  const stub = (pathname: string, search = "") => Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    resetLoginRedirectState();
    assign.mockClear();
    toastError.mockClear();
  });
  afterEach(() => Object.defineProperty(window, "location", { configurable: true, value: real }));

  it("varios 401 simultáneos hacen una sola navegación", () => {
    stub("/roadmap");
    redirectToLogin();
    redirectToLogin();
    redirectToLogin();
    expect(assign).toHaveBeenCalledTimes(1);
  });
  it("un segundo 401 en menos de 10 s desde la misma ruta no recarga y avisa", () => {
    stub("/roadmap");
    redirectToLogin();
    resetLoginRedirectState(); // simula la recarga de la página
    redirectToLogin();
    expect(assign).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith(SESSION_REDIRECT_BLOCKED_MESSAGE, expect.anything());
  });
  it("pasados 10 s o desde otra ruta sí redirige", () => {
    stub("/roadmap");
    sessionStorage.setItem(SESSION_REDIRECT_KEY, JSON.stringify({ at: Date.now() - 11_000, target: "/login?next=%2Froadmap" }));
    redirectToLogin();
    expect(assign).toHaveBeenCalledTimes(1);
    resetLoginRedirectState();
    stub("/metrics");
    redirectToLogin();
    expect(assign).toHaveBeenCalledTimes(2);
    expect(toastError).not.toHaveBeenCalled();
  });
  it("/loginx no cuenta como /login, ni como destino inválido", () => {
    stub("/loginx");
    redirectToLogin();
    expect(assign).toHaveBeenCalledTimes(1);
    expect(safeInternalPath("/loginx")).toBe("/loginx");
    expect(safeInternalPath("/login")).toBeNull();
    expect(safeInternalPath("/login/x")).toBeNull();
    expect(safeInternalPath("/login#a")).toBeNull();
  });
  it("limpia solo la invitación; conserva la intención de unirse y cv_next", () => {
    stub("/roadmap");
    sessionStorage.setItem("cv:invite_params", "{}");
    sessionStorage.setItem("cv:pending_membership", "{}");
    localStorage.setItem("cv:membership_intent", "CODE");
    sessionStorage.setItem("cv_next", "/x");
    redirectToLogin();
    expect(sessionStorage.getItem("cv:invite_params")).toBeNull();
    expect(sessionStorage.getItem("cv:pending_membership")).toBe("{}");
    expect(localStorage.getItem("cv:membership_intent")).toBe("CODE");
    expect(sessionStorage.getItem("cv_next")).toBe("/x");
  });
  it("el aviso del 401 repetido usa un Button ds, dura 20 s y Reintentar limpia el marcador y recarga", () => {
    const reload = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { pathname: "/roadmap", search: "", assign, reload } });
    redirectToLogin();
    resetLoginRedirectState();
    redirectToLogin();
    const opts = toastError.mock.calls[0][1];
    expect(opts.duration).toBe(20000);
    expect(opts.id).toBe("session-redirect-blocked");
    expect(opts.position).toBe("top-center");
    expect(opts.action.props.children).toBe("Reintentar");
    expect(opts.action.props.variant).toBe("secondary");
    opts.action.props.onClick();
    expect(sessionStorage.getItem(SESSION_REDIRECT_KEY)).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('"/login/..", "/login/" y "/login?x" cuentan como login; "/loginx" no', () => {
    for (const [pathname, search] of [["/login/..", ""], ["/login/", ""], ["/login", "?x"]]) {
      resetLoginRedirectState();
      assign.mockClear();
      stub(pathname, search);
      redirectToLogin();
      expect(assign).not.toHaveBeenCalled();
    }
    resetLoginRedirectState();
    stub("/loginx");
    redirectToLogin();
    expect(assign).toHaveBeenCalledTimes(1);
    expect(safeInternalPath("/login/..")).toBeNull();
    expect(safeInternalPath("/login/")).toBeNull();
    expect(safeInternalPath("/login?x")).toBeNull();
  });
});
