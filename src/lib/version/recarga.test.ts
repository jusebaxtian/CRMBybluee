import { describe, expect, it } from "vitest";
import { esErrorDeVersion } from "@/lib/version/recarga";

describe("esErrorDeVersion", () => {
  it("reconoce los errores de una version vieja abierta", () => {
    expect(esErrorDeVersion("ChunkLoadError: Loading chunk 123 failed.")).toBe(true);
    expect(esErrorDeVersion("Loading chunk app/dashboard/page failed")).toBe(true);
    expect(esErrorDeVersion("Failed to fetch dynamically imported module: https://x/_next/static/chunks/a.js")).toBe(true);
    expect(esErrorDeVersion('Failed to find Server Action "7f3a". This request might be from an older or newer deployment.')).toBe(true);
    expect(esErrorDeVersion("Importing a module script failed.")).toBe(true);
  });

  it("no confunde errores normales", () => {
    expect(esErrorDeVersion("TypeError: Cannot read properties of undefined")).toBe(false);
    expect(esErrorDeVersion("No autorizado.")).toBe(false);
    expect(esErrorDeVersion("")).toBe(false);
    expect(esErrorDeVersion(null)).toBe(false);
  });
});
