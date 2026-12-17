import { describe, expect, it } from "vitest";
import { folderShareNames, folderSharingState, type AnyResourceShare, type DataRoomDocument } from "@/lib/dataRoom";

const doc = (extra: Partial<DataRoomDocument>) => ({ id: "d", folder_id: "f1", status: "uploaded", ...extra }) as DataRoomDocument;
const base = { folderChainIds: ["f0", "f1"], sharedFolderIds: new Set<string>(), folderDocuments: [] as DataRoomDocument[] };

describe("folderSharingState", () => {
  it("dueño con shares cargados: compartida si la carpeta o una ancestra está en la lista", () => {
    expect(folderSharingState({ ...base, sharesReady: true, sharedFolderIds: new Set(["f0"]) })).toBe("shared");
    expect(folderSharingState({ ...base, sharesReady: true, sharedFolderIds: new Set(["f1"]) })).toBe("shared");
  });

  it("dueño con shares cargados y ninguna carpeta de la cadena compartida: privada", () => {
    expect(folderSharingState({ ...base, sharesReady: true, sharedFolderIds: new Set(["otra"]) })).toBe("private");
  });

  it("dueño con la consulta cargando o fallada (sharesReady false) y sin documentos: no sabe, nunca privada", () => {
    expect(folderSharingState({ ...base, sharesReady: false, sharedFolderIds: new Set(["f0"]) })).toBe("unknown");
  });

  it("sin la lista, lee shared_via_folder de los documentos de la carpeta", () => {
    expect(folderSharingState({ ...base, sharesReady: false, folderDocuments: [doc({ shared_via_folder: true })] })).toBe("shared");
    expect(folderSharingState({ ...base, sharesReady: false, folderDocuments: [doc({ shared_via_folder: false })] })).toBe("private");
  });

  it("cualquier señal de compartido gana: la lista dice que no pero un documento dice true", () => {
    expect(folderSharingState({ ...base, sharesReady: true, sharedFolderIds: new Set(), folderDocuments: [doc({ shared_via_folder: true })] })).toBe("shared");
  });

  it("la lista dice que sí y los documentos dicen false: compartida", () => {
    expect(folderSharingState({ ...base, sharesReady: true, sharedFolderIds: new Set(["f0"]), folderDocuments: [doc({ shared_via_folder: false })] })).toBe("shared");
  });

  it("lista cargada sin shares y documentos en false: privada", () => {
    expect(folderSharingState({ ...base, sharesReady: true, folderDocuments: [doc({ shared_via_folder: false })] })).toBe("private");
  });

  it("un documento missing con true no cuenta, ni con la lista cargada", () => {
    expect(folderSharingState({ ...base, sharesReady: true, folderDocuments: [doc({ status: "missing", shared_via_folder: true })] })).toBe("private");
    expect(folderSharingState({ ...base, sharesReady: false, folderDocuments: [doc({ status: "missing", shared_via_folder: true })] })).toBe("unknown");
  });

  it("uno true gana sobre uno false", () => {
    expect(folderSharingState({ ...base, sharesReady: false, folderDocuments: [doc({ shared_via_folder: false }), doc({ shared_via_folder: true })] })).toBe("shared");
  });

  it("sin el campo, o con documentos por subir (missing), no sabe", () => {
    expect(folderSharingState({ ...base, sharesReady: false, folderDocuments: [doc({})] })).toBe("unknown");
    expect(folderSharingState({ ...base, sharesReady: false, folderDocuments: [doc({ status: "missing", shared_via_folder: false })] })).toBe("unknown");
    expect(folderSharingState({ ...base, sharesReady: false, folderDocuments: [] })).toBe("unknown");
  });
});

const share = (folder_id: string | null, counterpart_name: string, extra: Partial<AnyResourceShare> = {}) =>
  ({ resource_type: "folder", folder_id, counterpart_name, is_expired: false, ...extra }) as AnyResourceShare;

describe("folderShareNames", () => {
  it("junta los fondos de la carpeta y sus ancestras, sin repetir ni vencidos ni de otras carpetas", () => {
    const shares = [share("f0", "Fondo A"), share("f1", "Fondo A"), share("f1", "Fondo B"), share("f1", "Vencido", { is_expired: true }), share("x", "Otro"), share(null, "Sin carpeta"), share("f1", "Doc", { resource_type: "document" })];
    expect(folderShareNames(shares, ["f0", "f1"])).toEqual(["Fondo A", "Fondo B"]);
  });
});
