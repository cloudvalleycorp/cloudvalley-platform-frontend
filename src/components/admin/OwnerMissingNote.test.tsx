import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OwnerMissingNote, isWithoutOwner } from "@/components/admin/OwnerMissingNote";

const org = { id: "c1", kind: "company" as const, is_active: true };
const admin = { is_owner: false };

describe("Organización sin dueño (D124)", () => {
  it("sin miembros o sin ninguna dueña activa se marca; con dueña activa no", () => {
    expect(isWithoutOwner(org, [admin])).toBe(true);
    expect(isWithoutOwner(org, [{ company_id: "c1", is_owner: false }])).toBe(true);
    expect(isWithoutOwner(org, [{ company_id: "c1", is_owner: true, is_active: false }])).toBe(true);
    expect(isWithoutOwner(org, [{ company_id: "c1", is_owner: true }])).toBe(false);
    expect(isWithoutOwner({ ...org, kind: "fund", id: "f1" }, [{ fund_id: "f1", is_owner: true }])).toBe(false);
  });

  it("dada de baja o sin la lista de usuarios no se afirma nada, salvo que el servidor la marque", () => {
    expect(isWithoutOwner({ ...org, is_active: false }, [admin])).toBe(false);
    expect(isWithoutOwner(org, [])).toBe(false);
    expect(isWithoutOwner({ ...org, needs_owner: true }, [])).toBe(true);
  });

  it("ofrece asignar desde Usuarios", () => {
    render(
      <MemoryRouter>
        <OwnerMissingNote org={org} users={[admin]} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Asignar desde Usuarios" })).toHaveAttribute("href", "/admin/users");
  });
});
