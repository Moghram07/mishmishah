"use client";

import { useEffect, useId, useState } from "react";
import type { BodyZone, BodyType } from "@/types";
import type { GlowPiece } from "@/lib/visualizer/tapPart";
import { bodyById, BODY_CANVAS } from "@/lib/mannequin/bodies";

/*
  The part a tap on the phone's figure found, lit softly (2026-12-25): a
  white shape of it over the figure.

  It is its own picture over the stage, not part of it: the stage is slow to
  draw, and a glow drawn in it would draw it again every frame it fades. Here
  it is drawn once, white through the masks the stage draws each region and
  the skin through — their silhouettes, nothing of their cloth to draw — and
  only its opacity changes, which the phone does without drawing anything
  again. What has no mask of its own (a button, a buckle) is the element
  itself, made white.

  A sleeve is lit within the arms' zones, the top without them — they are cut
  in one region of cloth — the line between them soft, not the zones' straight
  edge. What lies over the part (`over`: a jacket over a dress, the bare arms
  hanging in front of a skirt) is cut out of it; `plus` goes on after that cut.

  `held` (2026-12-26): it comes at once and stays, soft, while the bubble
  that names the part is up, and fades when that goes; never held, it comes
  and goes in a second.
*/
export function TapGlow({
  pieces,
  clip,
  cut,
  over,
  plus,
  held = false,
  body,
  viewBox,
  className,
  onDone,
}: {
  pieces: GlowPiece[];
  clip?: BodyZone[];
  cut?: BodyZone[];
  over?: GlowPiece[];
  plus?: GlowPiece[];
  held?: boolean;
  body: BodyType;
  viewBox: string;
  className?: string;
  /** It has gone. */
  onDone?: () => void;
}) {
  const raw = useId().replace(/:/g, "");
  const zones = bodyById(body).zones;
  const [W, H] = [BODY_CANVAS.width, BODY_CANVAS.height];
  /* held when it came: it stays until let go, then fades; else the one-second pulse */
  const [holding] = useState(held);
  const going = holding && !held;
  useEffect(() => {
    if (!going) return;
    const id = setTimeout(() => onDone?.(), 600);
    return () => clearTimeout(id);
    // once, as it is let go
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [going]);
  const draw = (p: GlowPiece, i: number) =>
    "mask" in p ? (
      <rect key={i} x="0" y="0" width={W} height={H} fill="#fff" mask={`url(#${p.mask})`} clipPath={p.clip ? `url(#${p.clip})` : undefined} />
    ) : (
      <use key={i} href={`#${p.use}`} filter={`url(#${raw}-white)`} />
    );
  const style: React.CSSProperties = holding
    ? going
      ? { opacity: 0, transition: "opacity 0.35s ease-out" }
      : { opacity: 0.42, animation: "tap-glow-in 0.3s ease-out" }
    : { animation: "tap-glow 1s ease-out forwards" };
  const covered = !!over && over.some((p) => "mask" in p);
  return (
    <svg
      aria-hidden
      data-tap-glow={going ? "going" : ""}
      viewBox={viewBox}
      className={className}
      style={{ pointerEvents: "none", willChange: "opacity", ...style }}
      onAnimationEnd={holding ? undefined : onDone}
      onTransitionEnd={going ? onDone : undefined}
    >
      <defs>
        <filter id={`${raw}-white`} x="-2%" y="-2%" width="104%" height="104%" colorInterpolationFilters="sRGB">
          <feFlood floodColor="#fff" result="white" />
          <feComposite in="white" in2="SourceAlpha" operator="in" result="shape" />
          <feGaussianBlur in="shape" stdDeviation="1.2" />
        </filter>
        {/* the line a sleeve meets its bodice along, faded over about 2 cm */}
        <filter id={`${raw}-soft`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        {clip && (
          <mask id={`${raw}-clip`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
            <g filter={`url(#${raw}-soft)`}>
              {clip.map((z) => (
                <path key={z} d={zones[z]} fill="#fff" />
              ))}
            </g>
          </mask>
        )}
        {cut && (
          <mask id={`${raw}-cut`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
            <rect x="0" y="0" width={W} height={H} fill="#fff" />
            <g filter={`url(#${raw}-soft)`}>
              {cut.map((z) => (
                <path key={z} d={zones[z]} fill="#000" />
              ))}
            </g>
          </mask>
        )}
        {covered && (
          <mask id={`${raw}-over`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
            <rect x="0" y="0" width={W} height={H} fill="#fff" />
            {over!.map((p, i) =>
              "mask" in p ? (
                <rect key={i} x="0" y="0" width={W} height={H} fill="#000" mask={`url(#${p.mask})`} clipPath={p.clip ? `url(#${p.clip})` : undefined} />
              ) : null
            )}
          </mask>
        )}
      </defs>
      <g mask={covered ? `url(#${raw}-over)` : undefined}>
        <g mask={clip ? `url(#${raw}-clip)` : cut ? `url(#${raw}-cut)` : undefined}>{pieces.map(draw)}</g>
      </g>
      {plus?.map((p, i) => draw(p, pieces.length + i))}
    </svg>
  );
}
