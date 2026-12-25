"use client";

import { useEffect, useId, useState } from "react";
import { afterShown } from "./afterShown";
import type { BodyZone, BodyType } from "@/types";
import type { GlowPiece } from "@/lib/visualizer/tapPart";
import { bodyById, BODY_CANVAS } from "@/lib/mannequin/bodies";

/*
  The part a tap on the phone's figure found, lit softly for a moment
  (2026-12-25): a white shape of it over the figure, fading in and out.

  It is its own picture over the stage, not part of it: the stage is slow to
  draw, and a glow drawn in it would draw it again every frame it fades. Here
  it is drawn once, white through the masks the stage draws each region and
  the skin through — their silhouettes, nothing of their cloth to draw — and
  only its opacity changes, which the phone does without drawing anything
  again. What has no mask of its own (a button, a buckle) is the element
  itself, made white. A sleeve is lit within the arms' zones, the top
  without them: they are cut in one region of cloth.
*/
export function TapGlow({
  pieces,
  clip,
  cut,
  body,
  viewBox,
  className,
  onDone,
}: {
  pieces: GlowPiece[];
  clip?: BodyZone[];
  cut?: BodyZone[];
  body: BodyType;
  viewBox: string;
  className?: string;
  /** Its fading is over. */
  onDone?: () => void;
}) {
  const raw = useId().replace(/:/g, "");
  const zones = bodyById(body).zones;
  /* its fading starts once it is on screen: a long frame before it would spend the moment unseen */
  const [run, setRun] = useState(false);
  useEffect(() => afterShown(0, () => setRun(true)), []);
  return (
    <svg
      aria-hidden
      data-tap-glow=""
      viewBox={viewBox}
      className={className}
      style={{ pointerEvents: "none", animation: "tap-glow 1s ease-out forwards", animationPlayState: run ? "running" : "paused", willChange: "opacity" }}
      onAnimationEnd={onDone}
    >
      <defs>
        <filter id={`${raw}-white`} x="-2%" y="-2%" width="104%" height="104%" colorInterpolationFilters="sRGB">
          <feFlood floodColor="#fff" result="white" />
          <feComposite in="white" in2="SourceAlpha" operator="in" result="shape" />
          <feGaussianBlur in="shape" stdDeviation="1.2" />
        </filter>
        {clip && (
          <clipPath id={`${raw}-clip`}>
            {clip.map((z) => (
              <path key={z} d={zones[z]} />
            ))}
          </clipPath>
        )}
        {cut && (
          <mask id={`${raw}-cut`} maskUnits="userSpaceOnUse" x="0" y="0" width={BODY_CANVAS.width} height={BODY_CANVAS.height}>
            <rect x="0" y="0" width={BODY_CANVAS.width} height={BODY_CANVAS.height} fill="#fff" />
            {cut.map((z) => (
              <path key={z} d={zones[z]} fill="#000" />
            ))}
          </mask>
        )}
      </defs>
      <g clipPath={clip ? `url(#${raw}-clip)` : undefined} mask={cut ? `url(#${raw}-cut)` : undefined}>
        {pieces.map((p, i) =>
          "mask" in p ? (
            <rect key={i} x="0" y="0" width={BODY_CANVAS.width} height={BODY_CANVAS.height} fill="#fff" mask={`url(#${p.mask})`} clipPath={p.clip ? `url(#${p.clip})` : undefined} />
          ) : (
            <use key={i} href={`#${p.use}`} filter={`url(#${raw}-white)`} />
          )
        )}
      </g>
    </svg>
  );
}
