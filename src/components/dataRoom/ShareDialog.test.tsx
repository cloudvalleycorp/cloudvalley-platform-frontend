import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ShareDialog } from "@/components/dataRoom/ShareDialog";

afterEach(() => vi.unstubAllGlobals());

const NOTE = "Los fondos con acceso a su carpeta ya ven este documento. Para que dejen de verlo, deja de compartir la carpeta: se ocultan también los demás documentos que contiene.";
const renderDialog = (props: Partial<React.ComponentProps<typeof ShareDialog>>) => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ shares: [], connections: [] }), { status: 200 })));
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ShareDialog open onOpenChange={() => {}} companyId="c1" resourceType="document" resourceId="d1" resourceName="Doc" onTogglePublic={() => {}} {...props} />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe("ShareDialog: documento que ya se ve por su carpeta (FND-24)", () => {
  it("avisa que para ocultarlo hay que dejar de compartir la carpeta", () => {
    renderDialog({ sharedViaFolder: true });
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("si además es Visible para todos, la nota no aplica", () => {
    renderDialog({ sharedViaFolder: true, isPublic: true });
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it("sin shared_via_folder no muestra el aviso", () => {
    renderDialog({});
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it("en una carpeta no aplica", () => {
    renderDialog({ resourceType: "folder", sharedViaFolder: true });
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });
});

describe("ShareDialog: la descripción no promete lo que el vencimiento no hace", () => {
  it("documento y carpeta dicen que compartir es al instante y que el vencimiento se guarda con su botón", () => {
    const { unmount } = renderDialog({});
    expect(screen.getByText(/Compartir se aplica al instante\. El vencimiento se guarda con su botón\./)).toBeInTheDocument();
    expect(screen.queryByText(/Los cambios se aplican al instante/)).not.toBeInTheDocument();
    unmount();
    renderDialog({ resourceType: "folder" });
    expect(screen.getByText(/Compartir se aplica al instante\. El vencimiento se guarda con su botón\./)).toBeInTheDocument();
  });
});
