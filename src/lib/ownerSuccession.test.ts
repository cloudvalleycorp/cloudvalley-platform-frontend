import { describe, expect, it } from "vitest";
import { ownerDeactivationNote } from "@/lib/ownerSuccession";

const base = { email: "x@example.test", full_name: null, role: "user", company_id: "c1", company_name: "Org Uno", fund_id: null, fund_name: null, is_owner: false, is_active: true, created_at: null as string | null };
const u = (over: Record<string, unknown>) => ({ ...base, user_id: "u", ...over }) as typeof base & { user_id: string };

describe("ownerDeactivationNote (misma regla que shared/owner_succession.py)", () => {
  const owner = u({ user_id: "o", full_name: "Dueña", is_owner: true });

  it("no aplica si la persona no es dueña, ya está inactiva o es admin", () => {
    expect(ownerDeactivationNote([owner], u({ user_id: "m" }))).toBeNull();
    expect(ownerDeactivationNote([owner], { ...owner, is_active: false })).toBeNull();
    expect(ownerDeactivationNote([owner], { ...owner, role: "admin" })).toBeNull();
  });

  it("con otro dueño activo no cambia nada", () => {
    expect(ownerDeactivationNote([owner, u({ user_id: "p", is_owner: true })], owner)).toBeNull();
  });

  it("un otro dueño inactivo no cuenta: el sucesor es el miembro activo más antiguo", () => {
    const users = [
      owner,
      u({ user_id: "p", is_owner: true, is_active: false }),
      u({ user_id: "b", full_name: "Bea", created_at: "2026-05-01T00:00:00Z" }),
      u({ user_id: "a", full_name: "Ana", created_at: "2026-02-01T00:00:00Z" }),
      u({ user_id: "z", full_name: "Sin fecha" }),
    ];
    const note = ownerDeactivationNote(users, owner);
    expect(note).toContain("Ana pasa a ser dueño de Org Uno, por ser el miembro activo más antiguo.");
    expect(note).toContain("Si reactivas a Dueña, vuelve como miembro: tendrás que devolverle el rol desde Editar.");
  });

  it("sin fecha de alta va después y entre iguales decide el id", () => {
    const users = [owner, u({ user_id: "b", full_name: "Bea" }), u({ user_id: "a", full_name: "Ana" })];
    expect(ownerDeactivationNote(users, owner)).toContain("Ana pasa a ser dueño");
  });

  it("no mezcla organizaciones ni roles", () => {
    const users = [owner, u({ user_id: "x", full_name: "Otra org", company_id: "c2" }), u({ user_id: "y", full_name: "Fondo", role: "investor", company_id: null, fund_id: "c1" })];
    expect(ownerDeactivationNote(users, owner)).toBe("Org Uno queda sin ninguna persona activa. Nadie de su equipo podrá entrar.");
  });

  it("en un fondo usa el nombre del fondo", () => {
    const fundOwner = u({ user_id: "o", full_name: "Dueño", role: "investor", company_id: null, company_name: null, fund_id: "f1", fund_name: "Fondo Uno", is_owner: true });
    expect(ownerDeactivationNote([fundOwner], fundOwner)).toBe("Fondo Uno queda sin ninguna persona activa. Nadie de su equipo podrá entrar.");
  });
});
