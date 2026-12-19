import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const oyentes: Record<string, () => void> = {};
const registrar = (n: string, f: () => void) => {
  oyentes[n] = f;
};

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("document", { addEventListener: registrar });
  vi.stubGlobal("window", { addEventListener: registrar });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("refresco al volver a la app", () => {
  it("en uso normal refresca sin preguntar por la red", async () => {
    const red = vi.fn();
    vi.stubGlobal("fetch", red);
    const { registrarRunner, solicitarRefresco } = await import("./refresco-coordinado");
    const refrescar = vi.fn();
    registrarRunner(refrescar);
    solicitarRefresco(200);
    await vi.advanceTimersByTimeAsync(200);
    expect(refrescar).toHaveBeenCalledTimes(1);
    expect(red).not.toHaveBeenCalled();
  });

  it("al volver espera a que haya red y refresca una sola vez", async () => {
    const red = vi.fn().mockRejectedValueOnce(new TypeError("Load failed")).mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", red);
    const { registrarRunner, solicitarRefresco } = await import("./refresco-coordinado");
    const refrescar = vi.fn();
    registrarRunner(refrescar);
    oyentes.visibilitychange();
    solicitarRefresco(300);
    await vi.advanceTimersByTimeAsync(500);
    solicitarRefresco(0);
    await vi.advanceTimersByTimeAsync(50);
    expect(refrescar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(red).toHaveBeenCalledTimes(3);
    expect(refrescar).toHaveBeenCalledTimes(1);
  });

  it("deja de preguntar si se salio de la pagina", async () => {
    const red = vi.fn().mockRejectedValue(new TypeError("Load failed"));
    vi.stubGlobal("fetch", red);
    const { registrarRunner, solicitarRefresco } = await import("./refresco-coordinado");
    const quitar = registrarRunner(vi.fn());
    oyentes.visibilitychange();
    solicitarRefresco(0);
    await vi.advanceTimersByTimeAsync(100);
    quitar();
    await vi.advanceTimersByTimeAsync(1000);
    const hasta = red.mock.calls.length;
    await vi.advanceTimersByTimeAsync(20000);
    expect(red).toHaveBeenCalledTimes(hasta);
  });
});
