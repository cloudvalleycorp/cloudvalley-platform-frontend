import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { StartupDescriptionSection } from "@/components/profile/StartupDescriptionSection";

vi.mock("@/lib/counterpartProfile", async (orig) => ({
  ...(await orig<typeof import("@/lib/counterpartProfile")>()),
  useCounterpartProfile: () => ({ isLoading: false, isError: false, data: {}, refetch: vi.fn() }),
}));

describe("StartupDescriptionSection (AUD-556)", () => {
  it("si el servidor no manda `profile` muestra el estado vacío en vez de romper", () => {
    render(
      <MemoryRouter>
        <StartupDescriptionSection companyId="c1" />
      </MemoryRouter>,
    );
    expect(screen.getByText("La startup todavía no cargó su descripción.")).toBeInTheDocument();
  });
});
