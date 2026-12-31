import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth, GET_SESSION_URL } from "@/contexts/AuthContext";
import { ASSISTANT_DRAFT_KEY, IDENTITY_CHANGE_MARK_KEY } from "@/lib/sessionIdentity";
import { NEXT_KEY } from "@/lib/navigation";
import { MEMBERSHIP_INTENT_KEY } from "@/lib/membership";

/**
 * P0 de aislamiento: la cookie de sesión la comparten todas las pestañas. Si otra pestaña inicia sesión con otra persona,
 * esta pestaña no puede seguir mostrando la identidad ni los datos de la anterior.
 */
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const personA = { email: "a@x.co", user_id: "uA", role: "user", company_id: "cA", fund_id: null, is_owner: true, full_name: "Ana" };

let now = 1_000_000;
let assign: ReturnType<typeof vi.fn>;
let getSession: () => Response | Promise<Response>;
let sessionGets: number;

function stubFetch() {
  sessionGets = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url) === GET_SESSION_URL) {
        sessionGets += 1;
        return getSession();
      }
      if (String(url).endsWith("/refresh-session")) return json({ user_id: "uA", role: "user", company_id: "cA", email: "a@x.co" });
      return json({}, 200);
    }),
  );
}

async function mount(extra: { client?: QueryClient } = {}) {
  const client = extra.client ?? new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AuthProvider>{children}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const hook = renderHook(() => useAuth(), { wrapper });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return { ...hook, client };
}

const focus = async () => {
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  // deja resolver la promesa del pedido
  await act(async () => {
    await Promise.resolve();
  });
};

beforeEach(() => {
  now = 1_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign, href: "/" });
  sessionStorage.clear();
  getSession = () => json(personA);
  stubFetch();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

function seedPersonData(client: QueryClient) {
  client.setQueryData(["dashboard", "cA"], { secret: "datos de A" });
  sessionStorage.setItem(ASSISTANT_DRAFT_KEY, "borrador de A");
  sessionStorage.setItem(NEXT_KEY, "/roadmap");
}

describe("guardia de identidad al recuperar el foco", () => {
  it("(a) misma huella: no limpia ni navega", async () => {
    const { client } = await mount();
    seedPersonData(client);
    await focus();
    expect(sessionGets).toBe(2);
    expect(assign).not.toHaveBeenCalled();
    expect(client.getQueryData(["dashboard", "cA"])).toBeDefined();
    expect(sessionStorage.getItem(ASSISTANT_DRAFT_KEY)).toBe("borrador de A");
  });

  it("(b) otro user_id: cancela, limpia caché y almacenamiento y navega a /", async () => {
    const { client } = await mount();
    seedPersonData(client);
    const cancel = vi.spyOn(client, "cancelQueries");
    getSession = () => json({ ...personA, user_id: "uB", email: "b@x.co" });
    await focus();
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
    expect(cancel).toHaveBeenCalled();
    expect(client.getQueryData(["dashboard", "cA"])).toBeUndefined();
    expect(sessionStorage.getItem(ASSISTANT_DRAFT_KEY)).toBeNull();
    expect(sessionStorage.getItem(NEXT_KEY)).toBeNull();
  });

  it.each([
    ["role", { role: "investor" }],
    ["company_id", { company_id: "cZ" }],
    ["fund_id", { fund_id: "fZ" }],
    ["is_owner", { is_owner: false }],
  ])("(c) mismo user_id pero otro %s: navega a /", async (_name, patch) => {
    await mount();
    getSession = () => json({ ...personA, ...patch });
    await focus();
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
  });

  it("(d) 401: limpia y navega a /login", async () => {
    const { client } = await mount();
    seedPersonData(client);
    getSession = () => json({}, 401);
    await focus();
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
    expect(client.getQueryData(["dashboard", "cA"])).toBeUndefined();
    expect(sessionStorage.getItem(NEXT_KEY)).toBeNull();
  });

  it.each([
    ["500", () => json({}, 500)],
    ["error de red", () => Promise.reject(new TypeError("network"))],
    ["403 terms_acceptance_required", () => json({ code: "terms_acceptance_required" }, 403)],
  ])("(e) %s: no navega ni limpia", async (_name, reply) => {
    const { client } = await mount();
    seedPersonData(client);
    getSession = reply as () => Promise<Response>;
    await focus();
    expect(sessionGets).toBe(2);
    expect(assign).not.toHaveBeenCalled();
    expect(client.getQueryData(["dashboard", "cA"])).toBeDefined();
    expect(sessionStorage.getItem(ASSISTANT_DRAFT_KEY)).toBe("borrador de A");
  });

  it("(f) anti-bucle: un segundo cambio dentro de 10 s limpia pero no navega otra vez", async () => {
    const { client } = await mount();
    getSession = () => json({ ...personA, user_id: "uB" });
    await focus();
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem(IDENTITY_CHANGE_MARK_KEY)).not.toBeNull();
    seedPersonData(client);
    now += 4000; // pasa el tope de 3 s, sigue dentro de los 10 s
    await focus();
    await waitFor(() => expect(client.getQueryData(["dashboard", "cA"])).toBeUndefined());
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("(g) tope: dos focus seguidos hacen un solo pedido", async () => {
    await mount();
    await focus();
    await focus();
    expect(sessionGets).toBe(2); // carga inicial + una comprobación
    now += 3500;
    await focus();
    expect(sessionGets).toBe(3);
  });

  it("visibilitychange hacia visible también comprueba", async () => {
    await mount();
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(sessionGets).toBe(2));
  });

  it("sin persona en sesión la guardia no hace pedidos", async () => {
    getSession = () => json({}, 401);
    await mount();
    await focus();
    expect(sessionGets).toBe(1);
    expect(assign).not.toHaveBeenCalled();
  });

  it("(h) refreshSession con huella distinta dispara el cambio de identidad", async () => {
    const { result, client } = await mount();
    seedPersonData(client);
    getSession = () => json({ ...personA, user_id: "uB" });
    let ok = true;
    await act(async () => {
      ok = await result.current.refreshSession();
    });
    expect(ok).toBe(false);
    expect(assign).toHaveBeenCalledWith("/");
    expect(client.getQueryData(["dashboard", "cA"])).toBeUndefined();
    expect(result.current.user_id).toBe("uA"); // no se aplicó a medias
  });

  it("(h) refreshSession con la misma huella aplica y no navega", async () => {
    const { result } = await mount();
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(true);
    });
    expect(assign).not.toHaveBeenCalled();
  });

  it("(h) refreshSession de la misma persona con otra organización (acción propia) se aplica sin navegar", async () => {
    const { result } = await mount();
    getSession = () => json({ ...personA, company_id: "cNueva" });
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(true);
    });
    expect(assign).not.toHaveBeenCalled();
    expect(result.current.company_id).toBe("cNueva");
    // y la guardia al foco ya no lo ve como cambio
    await focus();
    expect(assign).not.toHaveBeenCalled();
  });

  it("(h) vista parcial con otro user_id dispara el cambio", async () => {
    const { result } = await mount();
    getSession = () => json({}, 500);
    vi.mocked(fetch).mockImplementation((async (url: string) =>
      String(url).endsWith("/refresh-session") ? json({ user_id: "uB", role: "user" }) : json({}, 500)) as typeof fetch);
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(false);
    });
    expect(assign).toHaveBeenCalledWith("/");
  });

  it("(h) vista parcial: no dispara por campos que no trae", async () => {
    const { result } = await mount();
    getSession = () => json({}, 500); // get-session falla: se aplica la vista corta (sin fund_id ni is_owner)
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(true);
    });
    expect(assign).not.toHaveBeenCalled();
  });

  it("(7) funciona sin QueryClient", async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter>
        <AuthProvider>{children}</AuthProvider>
      </MemoryRouter>
    );
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    getSession = () => json({ ...personA, user_id: "uB" });
    await focus();
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
  });
});

describe("(i) aviso entre pestañas", () => {
  class FakeChannel {
    static instances: FakeChannel[] = [];
    onmessage: ((e: { data: unknown }) => void) | null = null;
    posted: unknown[] = [];
    closed = false;
    constructor(public name: string) {
      FakeChannel.instances.push(this);
    }
    postMessage(m: unknown) {
      this.posted.push(m);
    }
    close() {
      this.closed = true;
    }
  }

  it("un mensaje dispara la re-lectura de get-session y no confía en su contenido", async () => {
    FakeChannel.instances = [];
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    const { unmount } = await mount();
    const channel = FakeChannel.instances[0];
    expect(channel.name).toBe("cv-auth");
    expect(channel.posted.length).toBe(1); // avisó al terminar de cargar la identidad
    // El mensaje dice "misma persona" pero el servidor dice otra: manda el servidor.
    getSession = () => json({ ...personA, user_id: "uB" });
    await act(async () => {
      channel.onmessage?.({ data: { user_id: "uA", role: "user" } });
    });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
    expect(sessionGets).toBe(2);
    unmount();
    expect(channel.closed).toBe(true);
  });

  it("un mensaje con la misma identidad en el servidor no navega aunque el contenido diga otra", async () => {
    FakeChannel.instances = [];
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    await mount();
    await act(async () => {
      FakeChannel.instances[0].onmessage?.({ data: { user_id: "uZ", role: "admin" } });
    });
    await waitFor(() => expect(sessionGets).toBe(2));
    expect(assign).not.toHaveBeenCalled();
  });

  it("sin BroadcastChannel no hay error", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const { result } = await mount();
    expect(result.current.user_id).toBe("uA");
  });
});

describe("(j) signOut", () => {
  it("limpia borrador y destino pendiente, publica el aviso y va a /login", async () => {
    class Ch {
      static last: Ch;
      posted: unknown[] = [];
      onmessage = null;
      constructor() {
        Ch.last = this;
      }
      postMessage(m: unknown) {
        this.posted.push(m);
      }
      close() {}
    }
    vi.stubGlobal("BroadcastChannel", Ch);
    const { result, client } = await mount();
    seedPersonData(client);
    const before = Ch.last.posted.length;
    await act(async () => {
      await result.current.signOut();
    });
    expect(sessionStorage.getItem(ASSISTANT_DRAFT_KEY)).toBeNull();
    expect(sessionStorage.getItem(NEXT_KEY)).toBeNull();
    expect(Ch.last.posted.length).toBe(before + 1);
    expect(assign).toHaveBeenCalledWith("/login");
  });
});

describe("R1 chequeo diferido y con tiempo máximo", () => {
  const tick = async () => {
    await act(async () => {
      await Promise.resolve();
    });
  };

  it("un evento durante un pedido en vuelo produce una segunda comprobación al terminar", async () => {
    await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let release: (r: Response) => void = () => {};
      getSession = () => new Promise<Response>((r) => (release = r));
      await focus(); // pedido 2 en vuelo
      expect(sessionGets).toBe(2);
      await focus(); // llega durante el vuelo: queda pendiente
      expect(sessionGets).toBe(2);
      getSession = () => json({ ...personA, user_id: "uB" });
      await act(async () => {
        release(json(personA)); // la comprobación en vuelo devuelve la identidad vieja
      });
      await tick();
      now += 3500;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3500);
      });
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
    expect(sessionGets).toBe(3);
  });

  it("dos eventos dentro del tope: una comprobación inmediata y una diferida", async () => {
    await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await focus();
      await focus();
      await focus();
      expect(sessionGets).toBe(2);
      now += 3000;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      await tick();
      expect(sessionGets).toBe(3);
      now += 10_000;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(sessionGets).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("un pedido que no responde se aborta y la guardia vuelve a funcionar", async () => {
    await mount();
    let aborted = false;
    vi.mocked(fetch).mockImplementation(((url: string, init?: RequestInit) => {
      if (String(url) !== GET_SESSION_URL) return Promise.resolve(json({}));
      sessionGets += 1;
      if (sessionGets === 2) {
        return new Promise<Response>((_res, rej) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            rej(new DOMException("aborted", "AbortError"));
          });
        });
      }
      return Promise.resolve(json({ ...personA, user_id: "uB" }));
    }) as unknown as typeof fetch);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await focus(); // se cuelga
      now += 5100;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5100);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(aborted).toBe(true);
    expect(assign).not.toHaveBeenCalled(); // timeout = fallo temporal
    await focus();
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
  });

  it("el temporizador pendiente no dispara tras desmontar", async () => {
    const { unmount } = await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await focus();
      await focus(); // deja temporizador
      unmount();
      now += 4000;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(sessionGets).toBe(2);
  });
});

describe("R2 rama anti-bucle", () => {
  it("deja la memoria sin la identidad anterior y no queda trabada", async () => {
    const { result, unmount } = await mount();
    getSession = () => json({ ...personA, user_id: "uB" });
    await focus();
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    // el aviso de la ventana ya está puesto: el siguiente cambio solo limpia
    await act(async () => {
      sessionStorage.setItem(IDENTITY_CHANGE_MARK_KEY, String(now));
    });
    unmount();
    const second = await mount();
    now += 4000;
    getSession = () => json({ ...personA, user_id: "uC" });
    await focus();
    await waitFor(() => expect(second.result.current.user_id).toBeNull());
    expect(assign).toHaveBeenCalledTimes(1);
    expect(second.result.current.role).toBeNull();
    expect(second.result.current.company_id).toBeNull();
    expect(second.result.current.user).toBeNull();
    expect(result.current).toBeDefined();
    // pasada la ventana, un proveedor nuevo vuelve a detectar y navegar
    now += 11_000;
    second.unmount();
    getSession = () => json(personA);
    const third = await mount();
    getSession = () => json({ ...personA, user_id: "uD" });
    now += 4000;
    await focus();
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(2));
    expect(third.result.current.user_id).toBe("uA");
  });
});

describe("R3 refreshSession sin poder confirmar la persona", () => {
  it("get-session caído y refresh sin user_id: no aplica y devuelve false", async () => {
    const { result } = await mount();
    getSession = () => json({}, 500);
    vi.mocked(fetch).mockImplementation((async (url: string) =>
      String(url).endsWith("/refresh-session")
        ? json({ role: "investor", fund_id: "fOtro", company_id: null })
        : json({}, 500)) as typeof fetch);
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(false);
    });
    expect(result.current.role).toBe("user");
    expect(result.current.fund_id).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it("get-session caído y refresh con el mismo user_id: se aplica", async () => {
    const { result } = await mount();
    vi.mocked(fetch).mockImplementation((async (url: string) =>
      String(url).endsWith("/refresh-session")
        ? json({ user_id: "uA", role: "user", company_id: "cNueva", email: "a@x.co" })
        : json({}, 500)) as typeof fetch);
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(true);
    });
    expect(result.current.company_id).toBe("cNueva");
  });
});

describe("R4 intención de unión", () => {
  beforeEach(() => localStorage.setItem(MEMBERSHIP_INTENT_KEY, '{"code":"ABC"}'));
  afterEach(() => localStorage.clear());

  it("el cambio de identidad la borra", async () => {
    await mount();
    getSession = () => json({ ...personA, user_id: "uB" });
    await focus();
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(localStorage.getItem(MEMBERSHIP_INTENT_KEY)).toBeNull();
  });

  it("signOut la borra", async () => {
    const { result } = await mount();
    await act(async () => {
      await result.current.signOut();
    });
    expect(localStorage.getItem(MEMBERSHIP_INTENT_KEY)).toBeNull();
  });

  it("misma persona (sin cambio de identidad): no la borra", async () => {
    const { result } = await mount();
    await focus();
    await act(async () => {
      await result.current.refreshSession();
    });
    expect(localStorage.getItem(MEMBERSHIP_INTENT_KEY)).toBe('{"code":"ABC"}');
  });
});

describe("R2-a navegación diferida de la rama anti-bucle", () => {
  const seedMark = (at: number) => sessionStorage.setItem(IDENTITY_CHANGE_MARK_KEY, String(at));
  const advance = async (ms: number) => {
    now += ms;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };

  // Los temporizadores falsos se activan después de montar (waitFor de mount usa setTimeout real).
  const fakeTimers = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  afterEach(() => vi.useRealTimers());

  it("no navega antes de que venza la ventana y navega a / después", async () => {
    await mount();
    fakeTimers();
    seedMark(now);
    getSession = () => json({ ...personA, user_id: "uB" });
    await focus();
    expect(assign).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9000); // la fecha simulada no avanza: la ventana sigue abierta
    });
    expect(assign).not.toHaveBeenCalled();
    await advance(1000 + 10_000); // vence el temporizador y la marca ya es vieja
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith("/");
  });

  it("un segundo cambio dentro de la ventana no arma otro temporizador", async () => {
    const { result } = await mount();
    fakeTimers();
    seedMark(now);
    getSession = () => json({ ...personA, user_id: "uB" });
    await focus();
    expect(result.current.user_id).toBeNull();
    // la persona entrante se adopta (identidad en memoria nula) y luego otra más cambia la cookie
    await act(async () => {
      await result.current.refreshSession();
    });
    expect(result.current.user_id).toBe("uB");
    const timersBefore = vi.getTimerCount();
    now += 4000;
    getSession = () => json({ ...personA, user_id: "uC" });
    await focus();
    expect(result.current.user_id).toBeNull();
    expect(vi.getTimerCount()).toBe(timersBefore); // sigue habiendo un solo temporizador diferido
    await advance(20_000);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("signOut cancela el temporizador diferido: no manda a / a quien está en /login", async () => {
    const { result } = await mount();
    fakeTimers();
    seedMark(now);
    getSession = () => json({ ...personA, user_id: "uB" });
    await focus();
    await act(async () => {
      await result.current.signOut();
    });
    assign.mockClear();
    await advance(30_000);
    expect(assign).not.toHaveBeenCalledWith("/");
  });

  it("no dispara tras desmontar", async () => {
    const { unmount } = await mount();
    fakeTimers();
    seedMark(now);
    getSession = () => json({ ...personA, user_id: "uB" });
    await focus();
    unmount();
    await advance(30_000);
    expect(assign).not.toHaveBeenCalled();
  });

  it("con la marca renovada difiere una sola vez y luego navega", async () => {
    await mount();
    fakeTimers();
    seedMark(now);
    getSession = () => json({ ...personA, user_id: "uB" });
    await focus();
    now += 10_000;
    seedMark(now - 9000); // otra pestaña renovó la marca: faltan 1000 ms
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(assign).not.toHaveBeenCalled(); // difirió
    seedMark(now); // la marca se renueva otra vez: ya no difiere más
    await advance(1000);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith("/");
  });
});

describe("R3-a identidad nula en memoria", () => {
  it("get-session inicial sin user_id: refreshSession adopta la identidad entrante sin navegar", async () => {
    const { user_id: _omit, email: _e, company_id: _c, ...withoutPerson } = personA;
    getSession = () => json(withoutPerson);
    const { result } = await mount();
    expect(result.current.user_id).toBeNull();
    expect(result.current.email).toBeNull();
    getSession = () => json(personA);
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(true);
    });
    expect(assign).not.toHaveBeenCalled();
    expect(result.current.user_id).toBe("uA");
  });

  it("con email visible y sin user_id, otra persona entrante: cambia de identidad y vacía el caché", async () => {
    const { user_id: _omit, ...withoutUserId } = personA;
    getSession = () => json(withoutUserId);
    const { result, client } = await mount();
    seedPersonData(client);
    getSession = () => json({ ...personA, user_id: "uB", email: "b@x.co" });
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(false);
    });
    expect(assign).toHaveBeenCalledWith("/");
    expect(client.getQueryData(["dashboard", "cA"])).toBeUndefined();
    expect(sessionStorage.getItem(ASSISTANT_DRAFT_KEY)).toBeNull();
  });

  it("con el mismo email (otra capitalización) y user_id nuevo no navega", async () => {
    const { user_id: _omit, ...withoutUserId } = personA;
    getSession = () => json(withoutUserId);
    const { result } = await mount();
    getSession = () => json({ ...personA, email: "A@X.co" });
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(true);
    });
    expect(assign).not.toHaveBeenCalled();
    expect(result.current.user_id).toBe("uA");
  });

  it("con ambos user_id distintos sigue navegando", async () => {
    const { result } = await mount();
    getSession = () => json({ ...personA, user_id: "uB" });
    await act(async () => {
      expect(await result.current.refreshSession()).toBe(false);
    });
    expect(assign).toHaveBeenCalledWith("/");
    expect(result.current.user_id).toBe("uA");
  });
});
