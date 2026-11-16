import { describe, expect, it } from "vitest";
import { activityLinkTarget } from "@/lib/adminActivityLink";

describe("activityLinkTarget", () => {
  it("una startup lleva a su ficha y un fondo a la suya", () => {
    expect(activityLinkTarget({ org_type: "company", org_id: "c1" })).toBe("/admin/startup/c1");
    expect(activityLinkTarget({ org_type: "fund", org_id: "f1" })).toBe("/admin/funds/f1");
  });
  it("sin startup no hay enlace (nunca /admin/startup/null)", () => {
    for (const org_id of [null, undefined, "", "null"]) expect(activityLinkTarget({ org_type: "company", org_id })).toBeNull();
  });
});
