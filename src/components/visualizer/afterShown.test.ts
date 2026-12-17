import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterShown } from "./afterShown";

/**
 * The undo toast's 4 s start once it is on screen (2026-12-17). Before that,
 * the clock started as the toast was added to the page, while the phone was
 * still drawing the whole figure again. WebKit's test build here spent about
 * 1.9 s on that frame, so the toast showed for about 2 s.
 */
describe("a toast's time", () => {
  let frames: (() => void)[] = [];
  const frame = (step: () => void) => frames.push(step);
  const cancelFrame = (id: number) => {
    frames[id - 1] = () => {};
  };
  /** The browser reaches its next frame: the steps waiting for it run. */
  const nextFrame = () => {
    const now = frames;
    frames = [];
    now.forEach((step) => step());
  };
  beforeEach(() => {
    frames = [];
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts once the frame carrying the toast is drawn, however long that frame takes", () => {
    const gone = vi.fn();
    afterShown(4000, gone, frame, cancelFrame);
    nextFrame(); // just before the frame with the toast is drawn
    vi.advanceTimersByTime(5000); // a slow phone drawing the whole figure again
    expect(gone).not.toHaveBeenCalled();
    nextFrame(); // that frame is on screen
    vi.advanceTimersByTime(3999);
    expect(gone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it("can be called off before either frame, between them, or while it counts", () => {
    const gone = vi.fn();
    afterShown(4000, gone, frame, cancelFrame)();
    nextFrame();
    nextFrame();
    vi.advanceTimersByTime(10_000);

    const offBetween = afterShown(4000, gone, frame, cancelFrame);
    nextFrame();
    offBetween();
    nextFrame();
    vi.advanceTimersByTime(10_000);

    const offCounting = afterShown(4000, gone, frame, cancelFrame);
    nextFrame();
    nextFrame();
    vi.advanceTimersByTime(2000);
    offCounting();
    vi.advanceTimersByTime(10_000);
    expect(gone).not.toHaveBeenCalled();
  });
});
