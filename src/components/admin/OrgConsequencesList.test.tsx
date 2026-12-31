import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { OrgConsequencesList } from "@/components/admin/OrgConsequencesList";

describe("OrgConsequencesList", () => {
  it("la lista usa el tamaño de texto base, igual que el resto del diálogo", () => {
    render(<OrgConsequencesList kind="company" />);
    expect(screen.getAllByRole("list")[0].className).toContain("text-base");
  });
});
