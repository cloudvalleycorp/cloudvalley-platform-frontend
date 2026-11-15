import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OrganizationProfileView } from "./OrganizationProfileView";
import { FundProfilePanel } from "@/components/connections/FundProfilePanel";
import type { Connection } from "@/lib/connections";
import type { CounterpartProfile } from "@/lib/counterpartProfile";

// S-D2: el logo viene del servidor; solo se usa como src de una imagen si es http(s). Radix no monta el <img> en jsdom
// hasta que carga, así que el Avatar se reemplaza por uno que monta el <img> tal cual para poder ver qué src recibiría.
vi.mock("@/components/ui/avatar", () => ({
  Avatar: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  AvatarImage: ({ src, alt }: { src?: string; alt?: string }) => <img src={src} alt={alt} data-testid="logo" />,
  AvatarFallback: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

const profile = (logo_url: string | null) => ({ name: "Fondo Norte", logo_url, description: null }) as unknown as CounterpartProfile;

const connection = (logo: string | null): Connection => ({
  connection_id: "k1",
  status: "connected",
  direction: "sent",
  counterpart_id: "f1",
  counterpart_name: "Fondo Norte",
  counterpart_type: "fund",
  message: null,
  requested_by_name: "Ana",
  created_at: "2026-10-01T00:00:00Z",
  responded_at: null,
  batch: null,
  year: null,
  counterpart_logo_url: logo,
  counterpart_vertical: null,
  counterpart_website_url: null,
  counterpart_linkedin_url: null,
});

const panel = (logo: string | null) =>
  render(
    <MemoryRouter>
      <FundProfilePanel connection={connection(logo)} sharedReports={[]} tasks={null} tasksFailed={false} onClose={() => {}} />
    </MemoryRouter>,
  );

describe("Logos de organizaciones solo con URL http(s) (S-D2)", () => {
  it("OrganizationProfileView no monta el img con javascript:", () => {
    const { container } = render(<OrganizationProfileView kind="fund" profile={profile("javascript:x")} />);
    expect(container.querySelector("img")).toBeNull();
  });

  it("OrganizationProfileView monta el img con https", () => {
    const { getByTestId } = render(<OrganizationProfileView kind="fund" profile={profile("https://cdn.example.com/logo.png")} />);
    expect(getByTestId("logo")).toHaveAttribute("src", "https://cdn.example.com/logo.png");
  });

  it("FundProfilePanel no monta el img con javascript:", () => {
    panel("javascript:x");
    expect(document.body.querySelector("img")).toBeNull();
  });

  it("FundProfilePanel monta el img con https", () => {
    panel("https://cdn.example.com/f.png");
    expect(document.body.querySelector("img")).toHaveAttribute("src", "https://cdn.example.com/f.png");
  });
});
