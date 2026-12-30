import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Index from "@/pages/Index";

const auth = { user: { id: "u" } as unknown, loading: false, isOrgViewer: false, isAdmin: false };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
const info = vi.fn();
const success = vi.fn();
vi.mock("sonner", () => ({ toast: { info: (m: string) => info(m), success: (m: string) => success(m) } }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{`${l.pathname}${l.search}`}</div>;
}
function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}
const where = () => screen.findByTestId("where");

beforeEach(() => {
  Object.assign(auth, { user: { id: "u" }, loading: false, isOrgViewer: false, isAdmin: false });
  info.mockClear();
  success.mockClear();
  sessionStorage.clear();
});

describe("Index: destino tras el enlace de acceso", () => {
  it("con sesión y ?next= válido navega a esa ruta", async () => {
    renderAt("/?next=%2Fdata-room%3Fdoc%3Dd1");
    expect((await where()).textContent).toBe("/data-room?doc=d1");
  });

  it("?next= inválido (externo, //, /login) se ignora y va al inicio del rol", async () => {
    for (const bad of ["https%3A%2F%2Fevil.com", "%2F%2Fevil.com", "%2Flogin"]) {
      const { unmount } = renderAt(`/?next=${bad}`);
      expect((await where()).textContent).toBe("/dashboard");
      unmount();
    }
    expect(info).not.toHaveBeenCalled();
  });

  it("un founder con un next de investor va a su inicio con aviso", async () => {
    renderAt("/?next=%2Foverview");
    expect((await where()).textContent).toBe("/dashboard");
    expect(info).toHaveBeenCalledTimes(1);
  });

  it("un investor sin next cae en /overview y un admin en /admin", async () => {
    auth.isOrgViewer = true;
    const a = renderAt("/");
    expect((await where()).textContent).toBe("/overview");
    a.unmount();
    Object.assign(auth, { isOrgViewer: false, isAdmin: true });
    renderAt("/");
    expect((await where()).textContent).toBe("/admin");
  });

  it("confirma el cambio de correo una vez cuando el servidor redirige con ?message=email_updated", async () => {
    renderAt("/?message=email_updated");
    expect((await where()).textContent).toBe("/dashboard");
    expect(success).toHaveBeenCalledTimes(1);
    expect(success).toHaveBeenCalledWith("Tu correo fue actualizado correctamente");
  });

  it("sin sesión no muestra la confirmación del correo", async () => {
    auth.user = null;
    renderAt("/?message=email_updated");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/login"));
    expect(success).not.toHaveBeenCalled();
  });

  it("sin next usa el respaldo de sessionStorage de la misma pestaña", async () => {
    sessionStorage.setItem("cv_next", "/roadmap");
    renderAt("/");
    expect((await where()).textContent).toBe("/roadmap");
  });

  it("sin sesión con ?next= lo pasa al login", async () => {
    auth.user = null;
    renderAt("/?next=%2Fdata-room");
    expect((await where()).textContent).toBe("/login?next=%2Fdata-room");
  });

  it("sin sesión y sin next va a /login", async () => {
    auth.user = null;
    renderAt("/");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/login"));
  });
});
