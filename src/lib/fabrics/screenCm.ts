/*
  CSS pixels in a centimetre of this screen, for showing cloth at its real
  size (the fabric page's real-size view, and the admin's review). A browser
  is not told how big its screen is, so this is the iPhones' own: 460 dots an
  inch at 3× (about 60 CSS pixels a centimetre), 326 at 2× (64); a desktop
  browser's nominal 96 an inch. Each place shows a 5 cm bar to check it by.
*/
export function pxPerCm(): number {
  const dpr = window.devicePixelRatio || 1;
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (!touch) return 96 / 2.54;
  return dpr >= 3 ? 460 / 3 / 2.54 : 326 / 2 / 2.54;
}
