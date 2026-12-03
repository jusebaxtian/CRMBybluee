import { describe, expect, it } from "vitest";
import { unirTelefonos } from "./telefonos-del-espacio";

describe("unirTelefonos", () => {
  it("pone primero el de registro y luego los vinculados, sin repetir", () => {
    expect(unirTelefonos("+57 300 111 2233", ["573001112233", "573004445566", "573007778899"])).toEqual([
      "573001112233",
      "573004445566",
      "573007778899",
    ]);
  });

  it("ignora vinculados vacios o con usuario de WhatsApp en vez de numero", () => {
    expect(unirTelefonos("573001112233", [null, undefined, "CO.1807539503622418", "573004445566"])).toEqual([
      "573001112233",
      "573004445566",
    ]);
  });

  it("sin telefono de registro, usa solo los vinculados", () => {
    expect(unirTelefonos(null, ["573004445566"])).toEqual(["573004445566"]);
    expect(unirTelefonos("", [])).toEqual([]);
  });
});
