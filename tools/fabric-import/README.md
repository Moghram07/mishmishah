# Fabric import (private)

A page on your own computer that turns a photo of a real cloth into a fabric in
the catalogue, at its true size. It is not part of the site.

## Photographing a fabric

- Lay the cloth flat. Hold the phone level above it, as straight as you can;
  the tool corrects a small tilt from the tape's own millimetre ticks.
- Lay the tape along one edge, and note which way: across the width (selvedge
  to selvedge) or along the length.
- Put the clear ruler with the colour strip in the picture.
- Leave clear cloth of at least 12 × 12 cm, away from the tape and the ruler,
  beside the stretch of tape between the two marks you will click.
- Use daylight with no shadow across the cloth. Iron out the folds first: a
  crease leaves faint shading in the tile.
- Save as JPEG: iPhone Settings › Camera › Formats › Most Compatible. The tool
  cannot read HEIC.
- When one colour fills the picture, the phone washes it towards grey and
  turns the tape's white blue. The strip squares put it back, so always click
  them. Then check that the tape's white looks white in the corrected photo.

## Importing it

1. Copy the photos into a folder of their own, for example `fabric-photos/fabric-02/`.
2. In the project folder, run `node tools/fabric-import/server.mjs` and open
   http://localhost:4500.
3. Choose the photo and press **Load**. Under **Tape runs**, say which way the
   tape lies.
4. **Scale.** Press **Tape mark 1** and click a centimetre mark on the tape, on
   its long tick, mid-tape (the magnifier at the bottom right helps). Press
   **Tape mark 2**, click a mark about 20 cm further on, and type the distance
   between them. Do the same on the clear ruler with **Ruler mark 1 / 2** (for
   example 1 and 15 cm, 14 apart). Press **Check scale**. A red box means the
   tape and the ruler disagree by more than 2%: check the clicks, or take the
   photo again.
5. **Area.** Press **Straighten and mark the area**, then drag a square on the
   straightened photo (1 cm grid). 10 cm is the default; bigger is better if
   the clear cloth allows. The square and its dashed 2 cm margin must stay on
   clear cloth.
6. **Colour.** Press **Show photo**, then **Click a strip square**, and click
   the white square and one or two grey squares. Press the button again to
   stop. A square blown out or near black is left out automatically. To keep
   the colours as photographed, click no square.
7. Press **Make tile** and check:
   - the colour before and after;
   - the photo and the tile at the same scale: click across one flower on
     each, and both show its size in cm;
   - the seams: about 100% means the edges meet like any two columns inside it.
8. **Details.** Fill in the names, type, colour family, pattern, width and the
   garments it suits, then press **Save to the catalogue**.
9. Run `npm run check:scale`. The tile is saved in `public/fabrics/real/` and
   the record in `src/lib/data/realFabrics.json`. It shows first in the
   picker, labelled «قماش حقيقي».

To redo a fabric, save again with the same id: it replaces the old one. The
original photos stay on this computer (`fabric-photos/` is not in git).
