import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Login from "@/pages/Login";
import { resetTs } from "@/test/turnstileMock";

const auth = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({
  REQUEST_MAGIC_LINK_URL: "https://api.test/request-magic-link",
  useAuth: () => ({ user: auth.user, loading: false }),
}));
vi.mock("@/lib/turnstile", async () => (await import("@/test/turnstileMock")).turnstileModule);

const SESSION = { id: "c1", email: "sesion@empresa.com" };
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
const posts = () => vi.mocked(fetch).mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === "POST");
const bodies = () => posts().map(([, i]) => JSON.parse(String((i as RequestInit).body)));

function setup(url: string, postReply: Response = reply(200)) {
  vi.mocked(fetch).mockImplementation(async (_u, init) =>
    (init as RequestInit | undefined)?.method === "POST" ? postReply.clone() : reply(200, { login_required: false, accept_invite_required: false, site_key: null }),
  );
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<p>RAIZ</p>} />
      </Routes>
    </MemoryRouter>,
  );
}
const send = () => fireEvent.click(screen.getByRole("button", { name: /^(Enviar enlace de acceso|Enviarme el enlace)$/ }));

beforeEach(() => {
  resetTs();
  auth.user = null;
  localStorage.clear();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(200));
});
afterEach(() => vi.restoreAllMocks());

describe("Login: reingreso con reauth=1", () => {
  it("con sesión y reauth=1 no redirige y el correo es de solo lectura con el de la sesión", () => {
    auth.user = SESSION;
    setup("/login?reauth=1&next=%2Fsettings%2Fmemoria");
    expect(screen.queryByText("RAIZ")).toBeNull();
    const input = screen.getByLabelText("Correo") as HTMLInputElement;
    expect(input).toHaveAttribute("readonly");
    expect(input.value).toBe(SESSION.email);
  });

  it.each(["", "2", "'", "true", "1x"])("con sesión y reauth=%j sigue redirigiendo", (v) => {
    auth.user = SESSION;
    setup(`/login?reauth=${encodeURIComponent(v)}`);
    expect(screen.getByText("RAIZ")).toBeInTheDocument();
  });

  it("con sesión y sin reauth sigue redirigiendo", () => {
    auth.user = SESSION;
    setup("/login");
    expect(screen.getByText("RAIZ")).toBeInTheDocument();
  });

  it("sin sesión y reauth=1 es el formulario normal y editable", () => {
    setup("/login?reauth=1");
    expect(screen.getByLabelText("Correo")).not.toHaveAttribute("readonly");
  });

  it("el cuerpo usa el correo de la sesión aunque se manipule el input en el DOM", async () => {
    auth.user = SESSION;
    setup("/login?reauth=1&next=%2Fsettings%2Fmemoria");
    const input = screen.getByLabelText("Correo") as HTMLInputElement;
    input.removeAttribute("readonly");
    fireEvent.change(input, { target: { value: "otra@persona.com" } });
    send();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(bodies()[0]).toEqual({ email: SESSION.email, next: "/settings/memoria" });
  });

  it.each(["//x.com", "/login", "https://x", "", "/otra?x=1", "/ruta#h"])("next %j no se usa: cae a /settings/memoria", async (n) => {
    auth.user = SESSION;
    setup(`/login?reauth=1&next=${encodeURIComponent(n)}`);
    send();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(bodies()[0].next).toBe("/settings/memoria");
  });

  it("respeta un next interno válido sin consulta", async () => {
    auth.user = SESSION;
    setup("/login?reauth=1&next=%2Fsettings%2Fequipo");
    send();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(bodies()[0].next).toBe("/settings/equipo");
  });

  it.each([429, 503])("con %i no muestra el aviso de enlace enviado", async (status) => {
    auth.user = SESSION;
    setup("/login?reauth=1", reply(status, { code: status === 429 ? "rate_limited" : "temporarily_unavailable" }));
    send();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/Te enviamos un enlace a sesion@empresa/)).toBeNull();
  });

  it("tras enviar muestra el mensaje honesto y no el del login normal", async () => {
    auth.user = SESSION;
    setup("/login?reauth=1");
    send();
    expect(await screen.findByText(/Te enviamos un enlace a sesion@empresa.com\. Ábrelo en este navegador y después pulsa de nuevo el botón donde lo dejaste\./)).toBeInTheDocument();
    // I6: el correo ya no va en texto plano: el mismo bloque del login normal, con enlace mailto propio del reingreso.
    expect(screen.queryByText(/team@cloudvalley\.vc/)).toBeNull();
    expect(screen.getByRole("link", { name: "escríbenos" })).toHaveAttribute("href", "mailto:team@cloudvalley.vc?subject=Confirmar%20que%20soy%20yo");
    // Área táctil de 44 px en pointer: coarse (técnica hit-target del catálogo, sin cambiar el tamaño visual) y anillo de foco propio. jsdom no mide: el tamaño real se ve en el navegador.
    const mail = screen.getByRole("link", { name: "escríbenos" });
    expect(mail).toHaveClass("hit-target");
    expect(mail.className).toContain("focus-visible:shadow-focus");
    expect(mail).not.toHaveAttribute("tabindex", "-1");
    expect(screen.queryByText(/volverás a la página donde estabas/)).toBeNull();
    expect(screen.queryByText(/Si tu correo está habilitado/)).toBeNull();
    expect(screen.queryByText(/Si aún no tienes cuenta/)).toBeNull();
  });

  async function advance(seconds: number) {
    for (let i = 0; i < seconds; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
  }

  it("en reingreso el reenvío sigue deshabilitado a los 60 s, se habilita a los 65 s y reenvía con un clic", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      auth.user = SESSION;
      setup("/login?reauth=1");
      send();
      await screen.findByText(/Te enviamos un enlace a sesion@empresa/);
      expect(screen.getByRole("button", { name: /Reenviar en/ })).toBeDisabled();
      await advance(60);
      expect(screen.getByRole("button", { name: /Reenviar en/ })).toBeDisabled();
      await advance(5);
      const again = screen.getByRole("button", { name: "Enviar otro enlace" });
      expect(again).toBeEnabled();
      fireEvent.click(again);
      await waitFor(() => expect(posts()).toHaveLength(2));
      expect(bodies()[1]).toEqual({ email: SESSION.email, next: "/settings/memoria" });
      expect(screen.queryByLabelText("Correo")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("el login normal habilita el reenvío a los 60 s", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setup("/login");
      fireEvent.change(screen.getByLabelText("Correo"), { target: { value: "a@b.com" } });
      send();
      await screen.findByText(/Si tu correo está habilitado/);
      await advance(59);
      expect(screen.getByRole("button", { name: /Reenviar en/ })).toBeDisabled();
      await advance(1);
      expect(screen.getByRole("button", { name: "Enviar otro enlace" })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("en reingreso muestra la línea de contexto, el enlace a Memoria, la pista y el botón nuevos", () => {
    auth.user = SESSION;
    setup("/login?reauth=1");
    expect(screen.getByText("Para seguir, confirma que eres tú con un enlace a tu correo.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/settings/memoria");
    expect(screen.getByText("El enlace llegará al correo con el que entraste.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviarme el enlace" })).toBeInTheDocument();
    expect(screen.queryByText(/Por seguridad/)).toBeNull();
  });

  it("el login normal no muestra la línea de contexto ni el enlace a Memoria", () => {
    setup("/login");
    expect(screen.queryByText(/Para seguir, confirma/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Volver" })).toBeNull();
  });

  it("reauth=1&reauth=2 con sesión entra en reingreso y envía solo el correo de la sesión", async () => {
    auth.user = SESSION;
    setup("/login?reauth=1&reauth=2");
    expect(screen.queryByText("RAIZ")).toBeNull();
    send();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(bodies()[0]).toEqual({ email: SESSION.email, next: "/settings/memoria" });
  });

  it("reauth=%31 equivale a 1", () => {
    auth.user = SESSION;
    setup("/login?reauth=%31");
    expect(screen.queryByText("RAIZ")).toBeNull();
    expect(screen.getByLabelText("Correo")).toHaveAttribute("readonly");
  });
});

const markSent = (at: number = Date.now()) => localStorage.setItem("cv_reauth_sent_at", String(at));

describe("Login: enlace de reingreso vencido con sesión", () => {
  it("con sesión y error=invalid_link no redirige: muestra UN solo mensaje de enlace usado y el formulario de reingreso", () => {
    auth.user = SESSION;
    markSent();
    setup("/login?error=invalid_link");
    expect(screen.queryByText("RAIZ")).toBeNull();
    expect(screen.getAllByText(/Ese enlace ya no sirve: venció o ya se usó\./)).toHaveLength(1);
    expect(screen.queryByText("El enlace expiró o ya fue utilizado. Pide uno nuevo.")).toBeNull();
    expect(screen.queryByText(/ya estás dentro/)).toBeNull();
    const input = screen.getByLabelText("Correo") as HTMLInputElement;
    expect(input).toHaveAttribute("readonly");
    expect(input.value).toBe(SESSION.email);
    expect(screen.getByRole("button", { name: "Enviarme el enlace" })).toBeInTheDocument();
  });

  it("el payload usa user.email aunque se manipule el DOM y el next cae a Memoria", async () => {
    auth.user = SESSION;
    markSent();
    setup("/login?error=invalid_link");
    const input = screen.getByLabelText("Correo") as HTMLInputElement;
    input.removeAttribute("readonly");
    fireEvent.change(input, { target: { value: "otra@persona.com" } });
    send();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(bodies()[0]).toEqual({ email: SESSION.email, next: "/settings/memoria" });
  });

  it("con sesión y otro valor de error sigue redirigiendo", () => {
    auth.user = SESSION;
    setup("/login?error=otro");
    expect(screen.getByText("RAIZ")).toBeInTheDocument();
  });

  it("sin sesión y error=invalid_link es el formulario normal, editable, con el error", () => {
    setup("/login?error=invalid_link");
    expect(screen.getByText("El enlace expiró o ya fue utilizado. Pide uno nuevo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Correo")).not.toHaveAttribute("readonly");
    expect(screen.queryByText(/Para seguir, confirma/)).toBeNull();
  });

  it("con sesión y error=invalid_link SIN marca redirige a la raíz (un enlace viejo o una invitación no abren el reingreso)", () => {
    auth.user = SESSION;
    setup("/login?error=invalid_link");
    expect(screen.getByText("RAIZ")).toBeInTheDocument();
  });

  it.each([
    ["caducada", () => String(Date.now() - 31 * 60 * 1000)],
    ["no numérica", () => "abc"],
    ["futura", () => String(Date.now() + 60_000)],
    ["con signo", () => "-5"],
    ["decimal manipulada", () => "1e12"],
  ])("con marca %s redirige", (_n, val) => {
    auth.user = SESSION;
    localStorage.setItem("cv_reauth_sent_at", val());
    setup("/login?error=invalid_link");
    expect(screen.getByText("RAIZ")).toBeInTheDocument();
  });

  it("con marca vigente muestra el reingreso, el mensaje único de enlace usado y Volver apunta al next saneado", () => {
    auth.user = SESSION;
    markSent();
    setup("/login?error=invalid_link&next=%2Fsettings%2Fconexiones-ia");
    const used = screen.getByText(
      "Ese enlace ya no sirve: venció o ya se usó. Si ya lo abriste, vuelve a la pestaña donde lo dejaste y pulsa el botón de nuevo. Si te vuelve a pedir que confirmes, pide un enlace nuevo aquí.",
    );
    expect(used).toHaveAttribute("role", "alert");
    // I4: con el enlace usado no se repite la introducción.
    expect(screen.queryByText("Para seguir, confirma que eres tú con un enlace a tu correo.")).toBeNull();
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/settings/conexiones-ia");
  });

  it("I5: al enviar un enlace nuevo desde el aviso de enlace usado, el aviso desaparece", async () => {
    auth.user = SESSION;
    markSent();
    setup("/login?error=invalid_link");
    expect(screen.getByText(/Ese enlace ya no sirve/)).toBeInTheDocument();
    send();
    await screen.findByText(/Te enviamos un enlace a sesion@empresa/);
    expect(screen.queryByText(/Ese enlace ya no sirve/)).toBeNull();
  });

  it("P-09: con reauth=1 el correo se ve de solo lectura (readonly y aria-readonly) y el normal no", () => {
    auth.user = SESSION;
    const first = setup("/login?reauth=1");
    expect(screen.getByLabelText("Correo")).toHaveAttribute("aria-readonly", "true");
    first.unmount();
    auth.user = null;
    setup("/login");
    expect(screen.getByLabelText("Correo")).not.toHaveAttribute("aria-readonly");
    expect(screen.getByLabelText("Correo")).not.toHaveAttribute("readonly");
  });

  it("con reauth=1 no hace falta marca y no muestra el aviso de ya estás dentro", () => {
    auth.user = SESSION;
    setup("/login?reauth=1&next=%2Fsettings%2Fconexiones-ia");
    expect(screen.queryByText("RAIZ")).toBeNull();
    expect(screen.queryByText(/ya estás dentro/)).toBeNull();
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/settings/conexiones-ia");
  });

  it("la marca se consume al leerla: se borra de localStorage y un segundo montaje sin marca redirige", () => {
    auth.user = SESSION;
    markSent();
    const first = setup("/login?error=invalid_link");
    expect(screen.queryByText("RAIZ")).toBeNull();
    expect(localStorage.getItem("cv_reauth_sent_at")).toBeNull();
    first.unmount();
    setup("/login?error=invalid_link");
    expect(screen.getByText("RAIZ")).toBeInTheDocument();
  });

  it("reauth_login_already_in ya no existe en el catálogo", async () => {
    const { memoriaText } = await import("@/lib/memoriaText");
    expect("reauth_login_already_in" in memoriaText).toBe(false);
  });

  it("el enlace Volver con un next inválido cae a /settings/memoria", () => {
    auth.user = SESSION;
    setup("/login?reauth=1&next=%2F%2Fx.com");
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/settings/memoria");
  });

  it("al enviar con éxito en reingreso guarda la marca con la hora", async () => {
    auth.user = SESSION;
    const before = Date.now();
    setup("/login?reauth=1");
    send();
    await screen.findByText(/Te enviamos un enlace a sesion@empresa/);
    const v = Number(localStorage.getItem("cv_reauth_sent_at"));
    expect(v).toBeGreaterThanOrEqual(before);
    expect(v).toBeLessThanOrEqual(Date.now());
  });

  it.each([429, 503])("con %i no guarda la marca", async (status) => {
    auth.user = SESSION;
    setup("/login?reauth=1", reply(status, { code: status === 429 ? "rate_limited" : "temporarily_unavailable" }));
    send();
    await screen.findByRole("alert");
    expect(localStorage.getItem("cv_reauth_sent_at")).toBeNull();
  });

  it("un fallo de red no guarda la marca y muestra el texto del catálogo", async () => {
    auth.user = SESSION;
    vi.mocked(fetch).mockRejectedValue(new Error("red"));
    render(
      <MemoryRouter initialEntries={["/login?reauth=1"]}>
        <Login />
      </MemoryRouter>,
    );
    send();
    expect(await screen.findByText("No pudimos enviar el enlace. Prueba de nuevo en un momento.")).toBeInTheDocument();
    expect(localStorage.getItem("cv_reauth_sent_at")).toBeNull();
  });

  it("un 429 en reingreso muestra el texto del catálogo", async () => {
    auth.user = SESSION;
    setup("/login?reauth=1", reply(429, { code: "rate_limited" }));
    send();
    expect(await screen.findByText(/Recibimos muchas solicitudes de acceso desde esta conexión/)).toBeInTheDocument();
  });

  it("un login normal enviado con éxito limpia la marca", async () => {
    markSent();
    setup("/login");
    fireEvent.change(screen.getByLabelText("Correo"), { target: { value: "a@b.com" } });
    send();
    await screen.findByText(/Si tu correo está habilitado/);
    expect(localStorage.getItem("cv_reauth_sent_at")).toBeNull();
  });

  it("en reingreso no recuerda el next ni muestra el pie en pasado antes de enviar", () => {
    auth.user = SESSION;
    sessionStorage.clear();
    setup("/login?reauth=1&next=%2Fsettings%2Fequipo");
    expect(screen.queryByText(/Sin contraseña/)).toBeNull();
    expect(sessionStorage.length + localStorage.length).toBe(0);
  });
});
