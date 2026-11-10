import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CounterpartLinks } from "@/pages/Connections";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const conn = (website: string | null, linkedin: string | null) =>
  ({ counterpart_name: "Acme", counterpart_vertical: null, counterpart_website_url: website, counterpart_linkedin_url: linkedin }) as never;

describe("Connections: enlaces de la otra organización", () => {
  it("enlaza solo http:// y https://", () => {
    render(<CounterpartLinks connection={conn("https://acme.com", "http://linkedin.com/company/acme")} />);
    expect(screen.getByLabelText("Sitio web de Acme")).toHaveAttribute("href", "https://acme.com");
    expect(screen.getByLabelText("LinkedIn de Acme")).toHaveAttribute("href", "http://linkedin.com/company/acme");
  });

  it("javascript:, data: y URLs sin esquema no se renderizan como enlace", () => {
    render(<CounterpartLinks connection={conn("javascript:alert(1)", "acme.com/in")} />);
    expect(screen.queryByLabelText("Sitio web de Acme")).toBeNull();
    expect(screen.queryByLabelText("LinkedIn de Acme")).toBeNull();
    expect(document.querySelector("a[href^='javascript']")).toBeNull();
  });
});
