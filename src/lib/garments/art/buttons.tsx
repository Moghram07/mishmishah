import type { ReactNode } from "react";
import type { ButtonColorId } from "@/types";

/**
 * A pearl button, photo 4's: a pale, faintly warm face — `PEARL.face` —
 * rimmed in a warm gold, as those are set, so it reads on a pale cloth as
 * the dark one does on a dark one; the lower side of its dome in a soft
 * shadow, and a bright sheen up toward the light.
 */
const PEARL = { face: "#efe9de", rim: "#a8916a", shade: "#8a7d6a", sheen: "#ffffff" };

/**
 * Buttons over the cloth, each solid, with the light on its domed face up
 * toward the light: a flat dark disc read on a pale cloth and vanished on a
 * dark one, and one drawn see-through let a print show through it. Every
 * button in the wardrobe is drawn this way: dark, or — a dress's, chosen so
 * — pearl.
 */
export function litButtons(at: readonly (readonly [number, number])[], r: number, color: ButtonColorId = "dark"): ReactNode {
  return (
    <g>
      {at.map(([x, y]) =>
        color === "pearl" ? (
          <g key={`${x}-${y}`}>
            <circle cx={x} cy={y} r={r} fill={PEARL.face} stroke={PEARL.rim} strokeWidth={r * 0.16} />
            <circle cx={x + r * 0.22} cy={y + r * 0.22} r={r * 0.72} fill={PEARL.shade} opacity="0.22" />
            <circle cx={x - r * 0.3} cy={y - r * 0.3} r={r * 0.42} fill={PEARL.sheen} opacity="0.8" />
          </g>
        ) : (
          <g key={`${x}-${y}`}>
            <circle cx={x} cy={y} r={r} fill="#2b211b" />
            <circle cx={x - r * 0.3} cy={y - r * 0.3} r={r * 0.4} fill="#ffffff" opacity="0.35" />
          </g>
        )
      )}
    </g>
  );
}
