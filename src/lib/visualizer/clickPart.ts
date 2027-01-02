import type { TapOpen, TapPoint } from "./tapPart";

/*
  A click on desktop's figure changes the part clicked (2027-01-02), as a tap
  does on the phone with a sheet open (MobileLayout's `act`) — desktop's panel
  is always open. The part is found as the phone finds it (`tapTarget`,
  `chooseTarget`); this says what the panel does with it:

  - on «القصّة» or «الإضافات»: that part's row, opened — the first of its
    parts the garment offers, in whichever of the two it is (the phone's
    `openDesign`): a sleeve, «الكم»; the top, «فتحة الرقبة»; a skirt or
    trousers, their shape and length; a belt, a tie or a collar, its own;
  - on «الأقمشة»: that part's cloth, chosen, and said — «قماش الأعلى» for a
    sleeve (the phone's `openCloth`);
  - a jacket or an abaya, or a part its garment has no row for: that
    garment's own — it becomes the one edited;
  - the skin: the skin tone, under the figure;
  - the empty background: nothing.
*/

/** The panel's groups: «القصّة», «الإضافات», «الأقمشة». */
export type PanelGroup = "cut" | "extras" | "fabrics";

export type ClickTodo =
  | { kind: "skin" }
  | { kind: "cloth"; garmentId: string; region: string; label: string }
  | { kind: "design"; garmentId: string; open: TapOpen };

/** What a click on the figure does, with the panel showing `group`; null for the empty background. */
export function clickTodo(tap: TapPoint | null, group: PanelGroup): ClickTodo | null {
  if (!tap) return null;
  const { target, cloth } = tap;
  if (target.open.kind === "skin" || !target.garmentId) return { kind: "skin" };
  if (group === "fabrics" && cloth) return { kind: "cloth", garmentId: target.garmentId, region: cloth.region, label: cloth.label };
  return { kind: "design", garmentId: target.garmentId, open: target.open };
}

/**
 * The row a part's design opens, of the rows the garment being edited has in
 * each group: the first of its parts offered. None — a jacket's, or parts it
 * has no row for: the garment's own.
 */
export function rowFor(open: TapOpen, rows: { cut: readonly string[]; extras: readonly string[] }): { group: "cut" | "extras"; id: string } | null {
  if (open.kind !== "part") return null;
  for (const id of open.ids) {
    if (rows.cut.includes(id)) return { group: "cut", id };
    if (rows.extras.includes(id)) return { group: "extras", id };
  }
  return null;
}
