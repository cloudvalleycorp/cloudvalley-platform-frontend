import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

describe("Pestañas", () => {
  it("cada pestaña lleva hit-target: en pointer coarse el ::after (touch.css) le da 44 px de área táctil sin cambiar el alto visual", () => {
    render(
      <Tabs value="a">
        <TabsList>
          <TabsTrigger value="a">Una</TabsTrigger>
          <TabsTrigger value="b">Otra</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    for (const name of ["Una", "Otra"]) expect(screen.getByRole("tab", { name }).className).toContain("hit-target");
  });
});
