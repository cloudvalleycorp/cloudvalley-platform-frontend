import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import {
  buildUpsertBody,
  compareTasks,
  describeUpsertResult,
  completionLabel,
  groupStartupTasks,
  groupTasksByStartup,
  isFundTask,
  matchesFilter,
  handleTaskWriteError,
  reopenedLabel,
  sortTasks,
} from "@/lib/tasks";

const t = (o: Record<string, unknown> = {}) => ({
  status: "pending" as const,
  is_overdue: false,
  due_date: null as string | null,
  created_at: null as string | null,
  ...o,
});

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock("@/lib/navigation", () => ({ redirectToLogin: vi.fn() }));

describe("orden", () => {
  it("vencidas, luego vencimiento ascendente, sin fecha al final, cumplidas abajo", () => {
    const sorted = sortTasks([
      t({ id: "sin" }),
      t({ id: "done", status: "done" }),
      t({ id: "tarde", due_date: "2026-12-30" }),
      t({ id: "pronto", due_date: "2026-12-01" }),
      t({ id: "vencida", is_overdue: true, due_date: "2026-10-01" }),
    ]) as unknown as { id: string }[];
    expect(sorted.map((x) => x.id)).toEqual(["vencida", "pronto", "tarde", "sin", "done"]);
    expect(compareTasks(t(), t())).toBe(0);
  });
});

describe("orden único con prioridad", () => {
  const ids = (xs: unknown[]) => (xs as { id: string }[]).map((x) => x.id);
  it("a igual fecha: Crítica, Recomendada, Opcional y sin prioridad", () => {
    const d = "2026-12-20";
    const sorted = sortTasks([
      t({ id: "sin", due_date: d }),
      t({ id: "opt", due_date: d, criticality: "optional" }),
      t({ id: "rec", due_date: d, criticality: "recommended" }),
      t({ id: "crit", due_date: d, criticality: "critical" }),
    ]);
    expect(ids(sorted)).toEqual(["crit", "rec", "opt", "sin"]);
  });
  it("la vencida va antes que la no vencida aunque la otra sea Crítica y más temprana", () => {
    const sorted = sortTasks([
      t({ id: "crit", due_date: "2026-12-01", criticality: "critical" }),
      t({ id: "venc", due_date: "2026-12-10", is_overdue: true, criticality: "optional" }),
    ]);
    expect(ids(sorted)).toEqual(["venc", "crit"]);
  });
  it("una Crítica sin fecha no pasa sobre una Opcional con fecha", () => {
    const sorted = sortTasks([
      t({ id: "critSinFecha", criticality: "critical" }),
      t({ id: "optConFecha", due_date: "2026-12-30", criticality: "optional" }),
    ]);
    expect(ids(sorted)).toEqual(["optConFecha", "critSinFecha"]);
  });
  it("la fecha manda sobre la prioridad y la creación desempata al final", () => {
    const sorted = sortTasks([
      t({ id: "critTarde", due_date: "2026-12-30", criticality: "critical" }),
      t({ id: "optPronto", due_date: "2026-12-01", criticality: "optional" }),
      t({ id: "viejaB", due_date: "2026-12-15", criticality: "critical", created_at: "2026-11-02" }),
      t({ id: "viejaA", due_date: "2026-12-15", criticality: "critical", created_at: "2026-11-01" }),
    ]);
    expect(ids(sorted)).toEqual(["optPronto", "viejaA", "viejaB", "critTarde"]);
  });
  it("las cumplidas siguen al final aunque sean Críticas", () => {
    const sorted = sortTasks([
      t({ id: "done", status: "done", criticality: "critical", due_date: "2026-12-01" }),
      t({ id: "opt", criticality: "optional" }),
    ]);
    expect(ids(sorted)).toEqual(["opt", "done"]);
  });
  it("el orden de los grupos no cambia: vencidas primero, luego alfabético, sin mirar la prioridad", () => {
    const groups = groupTasksByStartup([
      { ...t({ criticality: "critical", due_date: "2026-12-01" }), company_id: "a", company_name: "Alfa" },
      { ...t({ criticality: "optional", is_overdue: true, due_date: "2026-11-01" }), company_id: "z", company_name: "Zeta" },
      { ...t({ criticality: "critical" }), company_id: "b", company_name: "Beta" },
    ]);
    expect(groups.map((g) => g.name)).toEqual(["Zeta", "Alfa", "Beta"]);
  });
});

describe("grupos de la startup", () => {
  it("fondos con vencidas primero, luego alfabético; después Mis tareas y De CloudValley", () => {
    const groups = groupStartupTasks(
      [
        t({ scope: "admin" }),
        t({ scope: "startup", requested_by_user_id: "u1" }),
        t({ scope: "fund", fund_id: "b", fund_name: "Beta" }),
        t({ scope: "fund", fund_id: "a", fund_name: "Alfa" }),
        t({ scope: "fund", fund_id: "z", fund_name: "Zeta", is_overdue: true }),
      ],
    );
    expect(groups.map((g) => g.name)).toEqual(["Zeta", "Alfa", "Beta", "Mis tareas", "De CloudValley"]);
    expect(groups[0]).toMatchObject({ pending: 1, overdue: 1 });
  });
  it("el grupo sale solo de `scope`, sin adivinar por el autor", () => {
    const groups = groupStartupTasks([t({ scope: "fund", fund_id: "f1", fund_name: "Alfa" }), t({ scope: "startup" }), t({ requested_by_user_id: "u1" })]);
    expect(groups.map((g) => g.kind)).toEqual(["fund", "mine", "catalog"]);
  });
  it("isFundTask", () => {
    expect(isFundTask({ scope: "fund" })).toBe(true);
    expect(isFundTask({})).toBe(false);
    expect(isFundTask({ scope: "startup" })).toBe(false);
  });
});

describe("grupos del fondo y filtro", () => {
  it("agrupa por startup", () => {
    const g = groupTasksByStartup([
      { ...t(), company_id: "c1", company_name: "Acme" },
      { ...t({ is_overdue: true }), company_id: "c2", company_name: "Beta" },
      { ...t({ status: "done" }), company_id: "c1", company_name: "Acme" },
    ]);
    expect(g.map((x) => x.name)).toEqual(["Beta", "Acme"]);
    expect(g[1]).toMatchObject({ pending: 1, done: 1 });
  });
  it("matchesFilter", () => {
    expect(matchesFilter(t({ status: "done" }), "done")).toBe(true);
    expect(matchesFilter(t({ is_overdue: true }), "overdue")).toBe(true);
    expect(matchesFilter(t({ status: "done", is_overdue: true }), "overdue")).toBe(false);
    expect(matchesFilter(t({ status: "done" }), "pending")).toBe(false);
    expect(matchesFilter(t({ status: "done" }), "all")).toBe(true);
  });
});

describe("completionLabel", () => {
  it("no inventa quién cumplió", () => {
    expect(completionLabel({ status: "done", completed_at: "2026-11-03T15:00:00Z" })).toBe("Cumplida el 3 de noviembre de 2026");
    expect(completionLabel({ status: "done", completed_at: "2026-11-03T15:00:00Z", completed_by_name: "Ana" })).toBe(
      "Cumplida el 3 de noviembre de 2026 por Ana",
    );
    expect(completionLabel({ status: "pending" })).toBeNull();
  });
});

describe("reopenedLabel", () => {
  it("solo en pendientes con reopened_at, con quién si el servidor lo manda", () => {
    expect(reopenedLabel({ status: "pending", reopened_at: "2026-11-05T15:00:00Z", reopened_by_name: "Ana" })).toBe(
      "Reabierta el 5 de noviembre de 2026 por Ana",
    );
    expect(reopenedLabel({ status: "pending" })).toBeNull();
    expect(reopenedLabel({ status: "done", reopened_at: "2026-11-05T15:00:00Z" })).toBeNull();
  });
});

describe("describeUpsertResult", () => {
  const targets = [
    { id: "c1", name: "Acme" },
    { id: "c2", name: "Beta" },
  ];
  it("éxito con cantidad avisada, singular y plural", () => {
    expect(describeUpsertResult(false, { notified: 2, notify_failed: false, notify_skipped_company_ids: [] }, targets)).toEqual({
      success: "Tarea creada. Avisamos a 2 startups por correo",
      warning: null,
    });
    expect(describeUpsertResult(false, { notified: 1 }, targets).success).toBe("Tarea creada. Avisamos a 1 startup por correo");
    expect(describeUpsertResult(true, { notified: 0 }, targets)).toEqual({ success: "Tarea guardada", warning: null });
  });
  it("las salteadas se nombran con lo ya cargado; un id desconocido no se inventa", () => {
    const r = describeUpsertResult(false, { notified: 1, notify_skipped_company_ids: ["c2", "zzz"] }, targets);
    expect(r.warning).toBe("No pudimos avisar por correo a Beta y 1 startup más; la tarea igual quedó creada");
  });
  it("si falló el envío y nadie fue avisado, nombra a los destinos; si algunos sí, no adivina", () => {
    expect(describeUpsertResult(false, { notified: 0, notify_failed: true }, targets).warning).toBe(
      "No pudimos avisar por correo a Acme, Beta; la tarea igual quedó creada",
    );
    expect(describeUpsertResult(false, { notified: 1, notify_failed: true }, targets).warning).toContain("alguna de las startups");
  });
  it("sin cuerpo legible, solo el éxito base", () => {
    expect(describeUpsertResult(false, null)).toEqual({ success: "Tarea creada", warning: null });
  });
});

describe("handleTaskWriteError", () => {
  const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  beforeEach(() => vi.clearAllMocks());
  it("409 not_done explica que no hay nada que reabrir", async () => {
    expect(await handleTaskWriteError(res(409, { error: "not_done", code: "not_done" }))).toBe(true);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("no está cumplida"));
  });
  it("403 fund_task_completion_final: solo el fondo reabre", async () => {
    await handleTaskWriteError(res(403, { error: "fund_task_completion_final", code: "fund_task_completion_final" }));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Solo el fondo puede reabrirla"));
  });
  it("403 genérico usa el mensaje del caller y 200 no es error", async () => {
    await handleTaskWriteError(res(403, {}), { forbidden: "Solo el fondo." });
    expect(toast.error).toHaveBeenCalledWith("Solo el fondo.");
    expect(await handleTaskWriteError(res(200, {}))).toBe(false);
  });
});

describe("buildUpsertBody", () => {
  const draft = { title: " Cap table ", description: "", due_date: "", criticality: "recommended" as const, requires_doc: false, requires_report: false };
  it("crear: sin pilar, con destinos", () => {
    const body = buildUpsertBody(draft, { targetIds: ["c1"] });
    expect(body).not.toHaveProperty("pillar_id");
    expect(body).toMatchObject({ title: "Cap table", target_startup_ids: ["c1"], criticality: "recommended" });
    expect(body.task_id).toBeUndefined();
  });
  it("editar: manda el id real y solo lo cambiado (no pisa lo que no tocaste)", () => {
    const original = {
      task_id: "t1",
      title: "Cap table",
      description: "Detalle",
      criticality: "critical" as const,
      requires_doc: true,
      requires_report: false,
      due_date: "2026-12-01",
    };
    const body = buildUpsertBody(
      { title: "Cap table 2026", description: "Detalle", due_date: "2026-12-01", criticality: "critical", requires_doc: true, requires_report: false },
      { original },
    );
    expect(body).toEqual({ task_id: "t1", title: "Cap table 2026", order_index: 0 });
  });
  it("editar con datos que el servidor no mandó: lo no tocado no se envía", () => {
    const body = buildUpsertBody({ ...draft, title: "Nuevo" }, { original: { task_id: "t1", title: "Viejo" } });
    expect(body).toEqual({ task_id: "t1", title: "Nuevo", order_index: 0 });
  });
  it("editar: vaciar la fecha manda due_date null; cambiarla manda la nueva; no tocarla no manda nada", () => {
    const original = { task_id: "t1", title: "Cap table", due_date: "2026-12-01" };
    const base = { ...draft, title: "Cap table" };
    expect(buildUpsertBody({ ...base, due_date: "" }, { original }).due_date).toBeNull();
    expect(buildUpsertBody({ ...base, due_date: "2026-12-15" }, { original }).due_date).toBe("2026-12-15");
    expect(buildUpsertBody({ ...base, due_date: "2026-12-01" }, { original })).not.toHaveProperty("due_date");
    expect(buildUpsertBody({ ...base, due_date: "" }, { original: { task_id: "t1", title: "Cap table" } })).not.toHaveProperty("due_date");
  });
  it("editar: vaciar la descripción se manda explícito", () => {
    const body = buildUpsertBody({ ...draft, description: "" }, { original: { task_id: "t1", title: "Cap table", description: "Algo" } });
    expect(body.description).toBe("");
  });
});
