import { describe, expect, it } from "vitest";
import { SELFTEST_CASES, selftest } from "../../../tools/fabric-import/findCards.mjs";

/**
 * The card finder (`tools/fabric-import/findCards.mjs`, the phone-fabric plan's
 * round 1, 2026-12-26) on made-up photos with cards drawn where it is known:
 * each card found within 1.5 px of its corners, four rough taps up to 4 mm off
 * giving the same corners, a card printed at 95.5% read as such, and a tape
 * taken for no card. The real photos are run by hand (they are not in git):
 * `node tools/fabric-import/findCards.mjs fabric-photos/fabric-01/*.jpg`.
 */
describe("finding the printed card in a photo, with no clicks", () => {
  SELFTEST_CASES.forEach((name, i) => {
    it(name, () => {
      expect(selftest(() => {}, i)).toEqual([]);
    });
  });
});
