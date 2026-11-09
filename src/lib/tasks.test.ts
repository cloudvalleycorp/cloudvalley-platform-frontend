import { describe, expect, it } from "vitest";
import {
  buildUpsertBody,
  compareTasks,
  completionLabel,
  groupStartupTasks,
  groupTasksByStartup,
  isFundTask,
  matchesFilter,
  realTaskId,
  sortTasks,
} from "@/lib/tasks";

const t = (o: Record<string, unknown> = {}) => ({
  status: "pending" as const,
  is_overdue: false,
  due_date: null as string | null,
  created_at: null as string | null,
  ...o,
});

describe("realTaskId", () => {
  it("usa task_id si el servidor lo manda", () => {
    expect(realTaskId({ task_id: "t9", startup_task_id: "c1_t9", company_id: "c1" })).toBe("t9");
  });
  it("si no, quita el prefijo company_id del id compuesto", () => {
    expect(realTaskId({ startup_task_id: "c1_abc_def", company_id: "c1" })).toBe("abc_def");
  });
});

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
      "u1",
    );
    expect(groups.map((g) => g.name)).toEqual(["Zeta", "Alfa", "Beta", "Mis tareas", "De CloudValley"]);
    expect(groups[0]).toMatchObject({ pending: 1, overdue: 1 });
  });
  it("sin scope: sin autor es del catálogo, del propio usuario es propia, de otro es de un fondo", () => {
    const groups = groupStartupTasks([t(), t({ requested_by_user_id: "u1" }), t({ requested_by_user_id: "i1" })], "u1");
    expect(groups.map((g) => g.kind)).toEqual(["fund", "mine", "catalog"]);
  });
  it("isFundTask", () => {
    expect(isFundTask({ scope: "fund" })).toBe(true);
    expect(isFundTask({ fund_id: "f1" })).toBe(true);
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
  it("editar: vaciar la descripción se manda explícito", () => {
    const body = buildUpsertBody({ ...draft, description: "" }, { original: { task_id: "t1", title: "Cap table", description: "Algo" } });
    expect(body.description).toBe("");
  });
});
