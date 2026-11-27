import { fileStateMessage } from "@/lib/uploadValidation";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DocumentRow } from "@/components/dataRoom/DocumentRow";
import type { DataRoomDocument } from "@/lib/dataRoom";

const base = {
  id: "d1",
  folder_id: "f1",
  category: null,
  name: "Balance.pdf",
  status: "uploaded",
  file_url: null,
  task_id: null,
  task_title: null,
  is_public: true,
  verified_at: null,
  verified_by: null,
  created_at: "2026-11-01T00:00:00Z",
} as DataRoomDocument;

const renderRow = (doc: DataRoomDocument, canEdit = true) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <DocumentRow
          doc={doc}
          tasks={[]}
          canEdit={canEdit}
          isOwner={false}
          onOpen={vi.fn()}
          onUpload={vi.fn()}
          onDelete={vi.fn()}
          onLinkTask={vi.fn()}
          onTogglePrivacy={vi.fn()}
          onSetVerified={vi.fn()}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("DocumentRow: file_state", () => {
  it("inconsistent muestra la nota y conserva la acción de reemplazar", () => {
    renderRow({ ...base, file_state: "inconsistent" });
    expect(screen.getByRole("status").textContent).toBe("Este archivo no está disponible por ahora. Avisa a la startup.");
    expect(screen.getByLabelText("Reemplazar documento")).toBeTruthy();
  });

  it("al dueño le dice que vuelva a subirlo", () => {
    expect(fileStateMessage("inconsistent", true)).toBe("Este archivo no está disponible por ahora. Vuelve a subirlo o escríbenos a team@cloudvalley.vc.");
  });

  it("unavailable muestra la nota de verificación (también del lado fondo)", () => {
    renderRow({ ...base, file_state: "unavailable" }, false);
    expect(screen.getByRole("status").textContent).toBe("No pudimos verificar este archivo ahora. Prueba de nuevo en unos minutos.");
  });

  it("con URL de lectura no hay nota", () => {
    renderRow({ ...base, file_url: "https://x/y.pdf" });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
