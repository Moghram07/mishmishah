import { DIAG_KEY, diagOn } from "@/lib/diag/flag";
import { SHARP3_EVENT, SHARP3_KEY } from "./stagePicture";

/*
  The diagnostic mode's switch for the phone's sharper pictures (2027-01-01):
  the sharp picture at 3× the screen's pixels and the zoom to 4×, instead of
  2× and 3× — for the user to compare the two on their own phone. A setting,
  kept under its one key; nothing measured. Off without the mode.
*/

/** Whether the sharper pictures are on: the mode on, and the switch. */
export function readSharp3(): boolean {
  try {
    return diagOn(location.search, localStorage.getItem(DIAG_KEY)) && localStorage.getItem(SHARP3_KEY) === "1";
  } catch {
    return false;
  }
}

/** Turn them on or off, and tell an open visualizer at once. */
export function setSharp3(on: boolean): void {
  try {
    if (on) localStorage.setItem(SHARP3_KEY, "1");
    else localStorage.removeItem(SHARP3_KEY);
  } catch {
    /* storage closed: nothing to keep it in */
  }
  dispatchEvent(new Event(SHARP3_EVENT));
}

/** Listen for the switch being turned, here or in another tab. */
export function subscribeSharp3(fn: () => void): () => void {
  addEventListener(SHARP3_EVENT, fn);
  addEventListener("storage", fn);
  return () => {
    removeEventListener(SHARP3_EVENT, fn);
    removeEventListener("storage", fn);
  };
}
