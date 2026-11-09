import { describe, expect, it } from "vitest";
import { FILE_TYPE_MESSAGE, OWNER_REQUIRED_MESSAGE, uploadCodeMessage, validateUploadFile } from "@/lib/uploadValidation";

const MB = 1024 * 1024;

describe("validateUploadFile (M19)", () => {
  it.each(["a.pdf", "a.XLSX", "a.xls", "a.csv", "a.docx", "a.pptx", "a.png", "a.jpg", "a.jpeg", "a.webp"])("acepta %s", (name) => {
    expect(validateUploadFile({ name, size: 1000 })).toBeNull();
  });
  it.each(["a.exe", "a.svg", "a.html", "sin_extension", "a.pdf.zip"])("rechaza %s con el motivo", (name) => {
    expect(validateUploadFile({ name, size: 10 })).toBe(FILE_TYPE_MESSAGE);
  });
  it("tope de 25 MB: 25 MB pasa, un byte más no", () => {
    expect(validateUploadFile({ name: "a.pdf", size: 25 * MB })).toBeNull();
    expect(validateUploadFile({ name: "a.pdf", size: 25 * MB + 1 })).toBe("El archivo pesa más de 25 MB.");
  });
  it("respeta max_bytes del servidor", () => {
    expect(validateUploadFile({ name: "a.pdf", size: 6 * MB }, 5 * MB)).toBe("El archivo pesa más de 5 MB.");
  });
});

describe("uploadCodeMessage", () => {
  it("traduce los códigos del servidor", () => {
    expect(uploadCodeMessage("file_type_not_allowed")).toBe(FILE_TYPE_MESSAGE);
    expect(uploadCodeMessage("file_too_large")).toBe("El archivo pesa más de 25 MB.");
    expect(uploadCodeMessage("file_too_large", 10 * MB)).toBe("El archivo pesa más de 10 MB.");
    expect(uploadCodeMessage("invalid_size")).toMatch(/tamaño/);
    expect(uploadCodeMessage("upload_not_found")).toMatch(/subirlo de nuevo/);
    expect(uploadCodeMessage("owner_required")).toBe(OWNER_REQUIRED_MESSAGE);
    expect(uploadCodeMessage("otro")).toBeNull();
  });
});
