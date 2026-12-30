/*
  A quiet moment on the page, for work that can wait (2026-12-30): the
  phone's pictures are drawn on the page's one thread, a few hundred
  milliseconds each on an older phone, and a tap that came in while one was
  drawing waited for it — "the site sometimes doesn't respond". So each waits
  for no finger on the screen, a while since the last one lifted (what the
  tap set off goes first), and two frames — the figure's own redraw, if one
  is coming, drawn before it.
*/

/** How long after the last touch, click, key or scroll the page counts as quiet. */
export const QUIET_AFTER_MS = 350;

/** A finger held this long with nothing heard from it is taken as lifted — one whose lifting the page never heard. */
const STUCK_MS = 15_000;

const down = new Map<number, number>();
let lastInput = -Infinity;
let listening = false;

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  const now = () => performance.now();
  const opts = { capture: true, passive: true } as const;
  addEventListener("pointerdown", (e) => {
    down.set(e.pointerId, now());
    lastInput = now();
  }, opts);
  addEventListener("pointermove", (e) => {
    if (down.has(e.pointerId)) {
      down.set(e.pointerId, now());
      lastInput = now();
    }
  }, opts);
  const up = (e: PointerEvent) => {
    down.delete(e.pointerId);
    lastInput = now();
  };
  addEventListener("pointerup", up, opts);
  addEventListener("pointercancel", up, opts);
  for (const type of ["keydown", "wheel", "scroll", "touchend", "touchcancel"]) addEventListener(type, () => (lastInput = now()), opts);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") down.clear();
  });
}

/** Whether the page is quiet now: nothing held, nothing for a while, shown. */
export function isQuiet(): boolean {
  const now = performance.now();
  for (const [id, at] of down) if (now - at > STUCK_MS) down.delete(id);
  return down.size === 0 && now - lastInput >= QUIET_AFTER_MS && document.visibilityState === "visible";
}

/** Resolves in the next quiet moment: quiet, then two frames and a task — and quiet still. */
export function quietMoment(): Promise<void> {
  listen();
  return new Promise((resolve) => {
    const check = () => {
      if (!isQuiet()) {
        setTimeout(check, Math.max(40, QUIET_AFTER_MS - (performance.now() - lastInput)));
        return;
      }
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          setTimeout(() => {
            if (isQuiet()) resolve();
            else check();
          }, 0)
        )
      );
    };
    check();
  });
}

/**
 * A breath between two steps of the same work: a task's pause, so a touch
 * that came in meanwhile is heard — and if one did, the next quiet moment.
 */
export async function breath(): Promise<void> {
  listen();
  await new Promise((r) => setTimeout(r, 0));
  if (!isQuiet()) await quietMoment();
}

/* listening from the moment the pictures' code arrives, so a touch just before the first picture is heard */
if (typeof window !== "undefined") listen();
