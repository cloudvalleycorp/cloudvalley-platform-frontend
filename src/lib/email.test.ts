import { describe, expect, it } from "vitest";
import { isValidEmailFormat } from "@/lib/email";

describe("isValidEmailFormat", () => {
  it("acepta un email común, con espacios alrededor", () => {
    expect(isValidEmailFormat(" ana@empresa.com ")).toBe(true);
  });
  it.each(["", "ana", "ana@", "@empresa.com", "ana@empresa", "ana @empresa.com", "a@@b.com"])("rechaza %j", (v) => {
    expect(isValidEmailFormat(v)).toBe(false);
  });
});
