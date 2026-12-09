# Fabric import (private)

A page on your own computer that turns a photo of a real cloth into a fabric in
the catalogue, at its true size. It is not part of the site.

## Photographing a fabric

- Lay the cloth flat and iron out the folds: a crease leaves faint shading in
  the tile.
- Lay the printed calibration card flat on the cloth. Print it at 100%: its
  ruler must measure exactly 10 cm. Note which way its long side runs: across
  the width (selvedge to selvedge) or along the length.
- Put the clear ruler in the picture too: it checks the card's scale.
- Leave clear cloth of at least 12 × 12 cm away from the card and the ruler:
  a 10 cm tile and its 2 cm for the seams.
- Hold the phone level above it, as straight as you can; the card's corners
  correct a small tilt.
- Use daylight with no shadow across the cloth, the phone's or your own. The
  tool evens out a soft shadow, but even light is best.
- Save as JPEG: iPhone Settings › Camera › Formats › Most Compatible. The tool
  cannot read HEIC.
- When one colour fills the picture, the phone washes it towards grey and
  turns the whites blue. The card's white and light-grey squares put it back,
  so always click them (not the strip on the ruler: it sits under plastic).
- For the width, take a second photo with the tape across the full width,
  selvedge to selvedge, and read the width from it.

## Importing it

1. Copy the photos into a folder of their own, for example `fabric-photos/fabric-02/`.
2. In the project folder, run `node tools/fabric-import/server.mjs` and open
   http://localhost:4500.
3. Choose the photo and press **Load**. Say which way the card's long side
   runs.
4. **Scale.** Press **Card corners** and click the centres of the card's four
   black corner squares, in any order (the magnifier at the bottom right
   helps). Each click snaps to its square's centre; the square with the white
   centre is the card's top-left. On card v1 the centres are 100 × 60 mm
   apart. Then press **Ruler mark 1**, click a long centimetre tick on the
   clear ruler, press **Ruler mark 2**, click another one, and type how far
   apart they are (for example 1 and 15 cm, 14 apart). Press **Check scale**:
   the corners are labelled where they snapped. A red box means the card and
   the ruler disagree by more than 2%: check the clicks, and that the card was
   printed at 100%.
   With no card: **Tape mark 1** and **Tape mark 2** on two centimetre marks
   about 20 cm apart, and type the distance.
5. **Area.** Press **Straighten and mark the area**, then drag a square on the
   straightened photo (1 cm grid). 10 cm is the default. The square and its
   dashed 2 cm margin must stay on clear cloth, away from the card and the
   ruler.
6. **Colour.** Press **Show photo**, then **Click a colour square**, and click
   the card's white square and its light-grey square. Press the button again
   to stop. The colour cast is taken out; the photo's brightness is kept. To
   keep the colours as photographed, click no square.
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
