/**
 * Calls `then` once `ms` have passed with what was just rendered on screen.
 *
 * A timer started straight away also counts the time the browser spends
 * drawing that change. When a sheet closes, the whole figure is drawn again,
 * and a slow phone can take seconds over that one frame (WebKit's test build
 * here takes about 2 s). A toast that lives 4 s would lose that time before
 * anyone could see it.
 *
 * The first animation frame runs just before the browser draws the frame
 * that carries the change. The second runs only once that frame has been
 * drawn, so the clock starts there.
 *
 * Returns a function that calls it off at any point.
 */
export function afterShown(
  ms: number,
  then: () => void,
  frame: (step: () => void) => number = (step) => requestAnimationFrame(step),
  cancelFrame: (id: number) => void = (id) => cancelAnimationFrame(id)
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let id = frame(() => {
    id = frame(() => {
      timer = setTimeout(then, ms);
    });
  });
  return () => {
    cancelFrame(id);
    if (timer !== undefined) clearTimeout(timer);
  };
}
