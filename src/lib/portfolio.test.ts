import { describe, expect, it } from "vitest";
import { portfolioFromSession } from "./portfolio";

const live = [
  { company_id: "a", name: "Alfa", logo_url: null },
  { company_id: "c", name: "Gamma", logo_url: null },
];

describe("portfolioFromSession", () => {
  it("con la lista viva, los ids y los nombres salen de ella y no de los arreglos viejos del token", () => {
    const out = portfolioFromSession({
      portfolio_companies: live,
      portfolio_company_ids: ["a", "b", "c"],
      portfolio_company_names: ["Alfa", "Beta", "Gamma"],
    });
    expect(out.ids).toEqual(["a", "c"]);
    expect(out.names).toEqual(["Alfa", "Gamma"]);
    expect(out.companies).toBe(live);
  });

  it("lista viva vacía: el portfolio queda vacío aunque el token todavía nombre startups desconectadas", () => {
    const out = portfolioFromSession({ portfolio_companies: [], portfolio_company_ids: ["b"], portfolio_company_names: ["Beta"] });
    expect(out).toEqual({ ids: [], names: [], companies: [] });
  });

  it("sin lista viva (otros roles o un servidor anterior): usa los arreglos sueltos", () => {
    expect(portfolioFromSession({ portfolio_companies: null, portfolio_company_ids: ["b"], portfolio_company_names: ["Beta"] })).toEqual({
      ids: ["b"],
      names: ["Beta"],
      companies: [],
    });
    expect(portfolioFromSession({})).toEqual({ ids: [], names: [], companies: [] });
  });

  it("ignora valores que no son arreglos", () => {
    expect(portfolioFromSession({ portfolio_company_ids: "x", portfolio_company_names: 5 })).toEqual({ ids: [], names: [], companies: [] });
  });
});
