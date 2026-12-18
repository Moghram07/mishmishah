# Fabric import (private)

A page on your own computer that turns a photo of a real cloth into a fabric in
the catalogue, at its true size. It is not part of the site.

## Photographing a fabric

At a shop, use [SHOP-CHECKLIST.md](SHOP-CHECKLIST.md): the same rules on one
page for a phone, with what to write down.

- Lay the cloth flat and iron out the folds: a crease leaves faint shading in
  the tile.
- Lay the printed calibration card flat on the cloth. Print it at 100%: its
  ruler must measure exactly 10 cm. Note which way its long side runs: across
  the width (selvedge to selvedge) or along the length.
- Put the clear ruler in the picture too: it checks the card's scale.
- Put the card at the edge of the cloth, and leave at least 35 × 35 cm of
  clear cloth beside it, away from the card and the ruler. A print's repeat
  is found only from two of them each way (`repeat.mjs`, below), and most
  repeats are under 17 cm. The square tile takes 10 cm and its seams 2 cm,
  so 20 × 20 cm is enough for plain cloth.
- Hold the phone level above it, as straight as you can; the card's corners
  correct a small tilt.
- Keep the phone's shadow (and your own) off the cloth and off the card.
  Have the light come from the side, not from behind you. A shadow left in
  the photo comes back on the dress as a stripe every repeat. The tool evens
  out a soft shadow, but not well enough to hide it.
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
10. **Bands.** Run `npx vitest run src/lib/fabrics/realBands.test.ts`: each
    row and column of the tile, averaged over 2.5 cm, must be within 3% of
    the tile's mean brightness. Then, with the dev server on :3000, run
    `node tools/fabric-import/dress-check.mjs <id>` to measure the same on the
    dress at 1×. A failure means a shadow is left in the tile, or its
    flowers bunch into rows. Mark the area again on evenly lit cloth.

To redo a fabric, save again with the same id: it replaces the old one. The
original photos stay on this computer (`fabric-photos/` is not in git).

## Finding a print's repeat

```
node tools/fabric-import/repeat.mjs <id> [--clear u0,v0,u1,v1]
node tools/fabric-import/repeat.mjs --selftest
```

After the fabric has been saved once, this finds how far its print repeats
across the width, how far along the length, and the shift: how far along each
repeat across lies from the one before it. It compares the straightened,
evened cloth with itself moved by every distance at once. A match of 100%
lands every motif on its twin; about 0 lands them anywhere. It prints:

- **across**, with its shift: the shortest move across that matches well,
  at the distance along that suits it best. The candidates are listed with
  their matches, and so is every shift near the best, in quarter
  centimetres.
- **along**: the shortest move straight down the length that matches. A
  move is judged only where 35% of the cloth is in both places, so a photo
  shows a repeat of up to about 65% of its clear length. When the repeat is
  longer, it says so: take a longer photo.
- **plain**: nothing matches beyond a motif's width. Any square tile will
  do.
- **stripes**: the cloth matches itself however far it moves one way, so it
  gives the repeat the other way, and a square tile of whole stripes for
  the import page.

It reads the cloth inside `--clear` (a rectangle in the tile's cm), else
inside the rectangle an oblong tile was cut from, else the whole photo less
the card, the tape and the ruler. For the last, nothing but cloth may be in
the photo. For a print it ends with the `oblong.mjs` command for the tile.
`--selftest` runs it on cloth made to order: plain, both stripes, an offset
print, a half drop, a photo too short, and a card lying on the cloth.

## One true print repeat: oblong, offset tiles

The page makes square tiles. A print whose repeat is not square, or whose
repeats across are offset along the length, gets a tile of one true repeat
from `oblong.mjs`, after the fabric has been saved once:

```
node tools/fabric-import/oblong.mjs <id> <across> <along> <shift> <out.webp> [preview.png] [--clear u0,v0,u1,v1] [--at u,v]
```

The numbers come from `repeat.mjs` (above). It uses the record's photo, card
or tape, orient and colour gains. `--clear` is the cloth it may take from,
a rectangle in the tile's cm that keeps clear of the card, the tape and the
ruler. `--at` is the tile's corner (by default, just inside the clear
corner). Once a tile is saved, the record keeps both (`source.oblong`), and
a run without them makes the same tile again. The tile is
`across` × `along` cm; `shift` is how far each repeat across lies further
along. The tile holds the cloth sheared back by the shift, and the site lays
it sheared (`fabricRepeat` in `src/lib/fabrics/patterns.ts`). Where the tile
needs cloth past the clear area (the tape, the ruler), it takes the same
print one repeat away. Last, the ground's light is evened row by row and column by
column over 2.5 cm (`evenGroundBands`), the flowers left as they lie: what
the light-evening leaves at the clear cloth's edges would come back as a band
every repeat. `groundBands` in its output is the most it changed a row or a
column. Put the file in `public/fabrics/real/`, and in the
record set `tilePx` (across), `tileHeightPx` (along), `shiftCm`, the new
`?v=` hash and colour, then run `npm run check:scale` and the bands test.
Try more than one shift: the lowest `mismatch` is the one the photo fits.
