import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useSessionPoll } from "@/hooks/useSessionPoll";

const refresh = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ refreshSession: refresh }) }));

function Probe({ on }: { on: boolean }) {
  useSessionPoll(on, 1000);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("useSessionPoll", () => {
  it("refresca la sesión sola mientras espera y al volver el foco", async () => {
    render(<Probe on />);
    await vi.advanceTimersByTimeAsync(3100);
    expect(refresh).toHaveBeenCalledTimes(3);
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledTimes(4);
  });

  it("no consulta si no está esperando", async () => {
    render(<Probe on={false} />);
    await vi.advanceTimersByTimeAsync(5000);
    expect(refresh).not.toHaveBeenCalled();
  });
});
