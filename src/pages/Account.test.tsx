import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Account from "@/pages/Account";

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search + l.hash}</div>;
}

describe("/account (AUD-346)", () => {
  it("redirige a /settings conservando query y hash", () => {
    render(
      <MemoryRouter initialEntries={["/account?block=members#top"]}>
        <Routes>
          <Route path="/account" element={<Account />} />
          <Route path="/settings" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("where").textContent).toBe("/settings?block=members#top");
  });
});
