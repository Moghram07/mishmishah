"use client";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { BodyZone, BodyType } from "@/types";
import type { GlowPiece } from "@/lib/visualizer/tapPart";
import { bodyById, BODY_CANVAS } from "@/lib/mannequin/bodies";
import { letGo, type GlowPicture } from "./stagePictures";
import { diagStage } from "@/lib/diag/note";

/** The latest a glow comes after the tap it answers was answered: later, never — the bubble is enough (round 4, the user's ask). */
export const GLOW_LATEST_MS = 300;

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

  A picture since 2027-01-01, like the figure under it (`stagePictures.ts`):
  drawn live, Safari showed the white before the silhouette it is drawn
  through — a white square on the dress (the user's XR). Now the drawing is
  drawn whole into a canvas, out of sight, with the silhouettes it borrows
  copied in, and shown once it lies on the figure; only then does it fade
  in or pulse.

  Never late (round 4): not ready `GLOW_LATEST_MS` after the tap was
  answered — zoomed in, that is after the wait for a second tap, the
  bubble's answer too — it is given up, and said in the diagnostic mode.
*/

interface GlowArtProps {
  pieces: GlowPiece[];
  clip?: BodyZone[];
  cut?: BodyZone[];
  over?: GlowPiece[];
  plus?: GlowPiece[];
  body: BodyType;
}

/** The glow's drawing: white through the stage's own masks, in the figure's units — drawn into a picture, never shown as it is. */
function TapGlowArt({ pieces, clip, cut, over, plus, body }: GlowArtProps) {
  const raw = useId().replace(/:/g, "");
  const zones = bodyById(body).zones;
  const [W, H] = [BODY_CANVAS.width, BODY_CANVAS.height];
  const draw = (p: GlowPiece, i: number) =>
    "mask" in p ? (
      <rect key={i} x="0" y="0" width={W} height={H} fill="#fff" mask={`url(#${p.mask})`} clipPath={p.clip ? `url(#${p.clip})` : undefined} />
    ) : (
      <use key={i} href={`#${p.use}`} filter={`url(#${raw}-white)`} />
    );
  const covered = !!over && over.some((p) => "mask" in p);
  return (
    <svg aria-hidden viewBox={BODY_CANVAS.viewBox}>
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

/** The glow's drawing, drawn afresh into a box never put in the page, as a copy — see `wholeFigure`. */
function glowArt(props: GlowArtProps): SVGSVGElement | null {
  const host = document.createElement("div");
  const root = createRoot(host, { identifierPrefix: "glow-" });
  try {
    flushSync(() => root.render(<TapGlowArt {...props} />));
    const svg = host.querySelector("svg");
    return svg ? (svg.cloneNode(true) as SVGSVGElement) : null;
  } finally {
    root.unmount();
  }
}

export function TapGlow({
  held = false,
  since,
  draw,
  className,
  onDone,
  ...art
}: GlowArtProps & {
  held?: boolean;
  /** When the tap it answers was answered (`performance.now()`). */
  since: number;
  /** Its picture, drawn and checked — see `PhonePictures.glow` — while `alive` says it is still wanted; null, none. */
  draw: (art: SVGSVGElement, alive: () => boolean) => Promise<GlowPicture | null>;
  className?: string;
  /** It has gone. */
  onDone?: () => void;
}) {
  /* held when it came: it stays until let go, then fades; else the one-second pulse */
  const [holding] = useState(held);
  const going = holding && !held;
  const [pic, setPic] = useState<GlowPicture | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  /*
    drawn once, as it comes — outside React's own work: the drawing is
    rendered into a root of its own — after the frame the tap's answer, its
    bubble, is painted in: copying the part's masks held that frame up (his
    suit's bubble 0.08 s later than without)
  */
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = () => performance.now() - since > GLOW_LATEST_MS;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(async () => {
        const svg = live && !late() ? glowArt(art) : null;
        const p = svg ? await draw(svg, () => live && !late()) : null;
        if (live && late()) {
          if (p) letGo(p.canvas);
          diagStage({ kind: "glow", size: "", ms: Math.round(performance.now() - since), ok: false, skipped: true, why: `not ready ${GLOW_LATEST_MS / 1000} s after the tap` });
          onDone?.();
        } else if (live) setPic(p);
        else if (p) letGo(p.canvas);
      }, 0);
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      if (timer !== undefined) clearTimeout(timer);
    };
    // once: a new part is a new glow (its `key`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!pic || !el) return;
    Object.assign(pic.canvas.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%" });
    el.replaceChildren(pic.canvas);
    return () => letGo(pic.canvas);
  }, [pic]);
  useEffect(() => {
    if (!going) return;
    const id = setTimeout(() => onDone?.(), 600);
    return () => clearTimeout(id);
    // once, as it is let go
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [going]);
  if (!pic) return null;
  const style: React.CSSProperties = holding
    ? going
      ? { opacity: 0, transition: "opacity 0.35s ease-out" }
      : { opacity: 0.42, animation: "tap-glow-in 0.3s ease-out" }
    : { animation: "tap-glow 1s ease-out forwards" };
  const covered = !!art.over && art.over.some((p) => "mask" in p);
  return (
    <div
      ref={box}
      aria-hidden
      data-tap-glow={going ? "going" : ""}
      data-glow-over={covered ? "cut" : ""}
      className={className}
      style={{ position: "absolute", ...pic.at, pointerEvents: "none", willChange: "opacity", ...style }}
      onAnimationEnd={holding ? undefined : onDone}
      onTransitionEnd={going ? onDone : undefined}
    />
  );
}
