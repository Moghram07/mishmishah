"use client";

import { useEffect, useRef, useState } from "react";
import { madePicture, wantPicture } from "./pictureCache";

/**
 * A picture the phone draws in the visitor's cloth — a part's option, the
 * home's first tile — asked for when it is first shown, and the cloth's own
 * colour until it is ready; wanted while it is shown (`wantPicture`). Give
 * it a `key` of its `id`: a new picture is a new one, not this one changing.
 */
export function DrawnPicture({
  id,
  draw,
  color,
  className = "h-full w-full object-cover object-top",
}: {
  id: string;
  draw: () => Promise<string | null>;
  color: string;
  className?: string;
}) {
  const [src, setSrc] = useState(() => madePicture(id));
  const drawNow = useRef(draw);
  drawNow.current = draw;
  useEffect(() => {
    if (madePicture(id)) return;
    const release = wantPicture(id);
    let live = true;
    void drawNow.current().then((url) => {
      if (live && url) setSrc(url);
    });
    return () => {
      live = false;
      release();
    };
  }, [id]);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={className} />
  ) : (
    <span aria-hidden className="block h-full w-full" style={{ backgroundColor: color }} />
  );
}
