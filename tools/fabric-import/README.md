# Fabric import (private)

A page on your own computer that turns a photo of a real cloth into a fabric in
the catalogue, at its true size. It is not part of the site.

## Photographing a fabric

At a shop, use [SHOP-CHECKLIST.md](SHOP-CHECKLIST.md): the same rules on one
page for a phone, with what to write down.

- Lay one layer of the cloth on a plain white board, with nothing printed
  under it (thin cloth shows it through), the board bigger than the photo,
  so that all the cloth in the photo lies flat on it. Iron out the folds: a
  crease leaves faint shading in the tile. Smooth it without pulling: pulled
  cloth stretches the print.
- Lay the printed calibration card on top, whole and flat, wholly on the
  board, all four corner squares in the photo, in a corner of it. A second
  card, if used, goes in the opposite corner. Print several cards at once,
  at the same print shop, on the same thick matte paper (about 300 g), at
  100% (never "Fit to page"), and check each once with a real ruler: its
  ruler must measure exactly 10 cm. One card in the first board photo
  (IMG_2610) read 9.5 cm: it had been printed at 95%. Note which way its
  long side runs: across the width (selvedge to selvedge) or along the
  length.
- No ruler is needed in the photo once the card is checked.
- Leave at least 35 × 35 cm of clear cloth beside the card. A print's
  repeat is found only from two of them each way (`repeat.mjs`, below), and
  most repeats are under 17 cm. The square tile takes 10 cm and its seams
  2 cm, so 20 × 20 cm is enough for plain cloth.
- Hold the phone straight above it, as level as you can; the card's corners
  correct a small tilt near the card. Farther off, a tilt of a degree or two
  changes the scale by several per cent: IMG_2610, 3° off, was 7% larger at
  its bottom than at its top. `camera.mjs` (below) takes that out.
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
   apart. If a clear ruler is in the photo, press **Ruler mark 1**, click a
   long centimetre tick on it, press **Ruler mark 2**, click another one, and
   type how far apart they are (for example 1 and 15 cm, 14 apart). Press
   **Check scale**:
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

## Finding the cards with no clicks

```
node tools/fabric-import/findCards.mjs <photo>... [--marks <dir>]
node tools/fabric-import/findCards.mjs --selftest
```

It finds every card v1 in a photo by itself: dark squares ringed by plain
paper, four at a time that make a card of the right shape, then the card's own
checkerboard (all 20 cells, dark and light in turn) settles it. Each card is
refined as a click on this page is. It prints each card's px a cm, the
checkerboard's agreement, whether the white-centred corner was seen, and how
taps 4 mm and 8 mm off each corner fare (the phone's fallback: four rough
taps). With two cards it compares their print, after taking the phone's tilt
out with the focal length from the EXIF. When the two cards' planes differ by
more than 3°, one card is bent or off the board, and it says so instead.
`--marks` draws the corners found on each photo. `--selftest` runs it on
made-up photos (one card, one upside down and tilted, two cards with one
printed at 95.5%, a tape with no card); the suite runs it too
(`src/lib/fabrics/findCards.test.ts`).

## The whole run, with no clicks

```
node tools/fabric-import/auto.mjs <photo> [--length down|across] [--no-lens] [--f35 mm] [--out <dir>] [--sweep]
```

One photo in; a tile and a draft record out, or a plain reason to take it
again, in English and Arabic. The steps, each timed (wall time, CPU time,
peak memory), cheap ones first, so a bad photo is turned down in about a
second:

1. **load**: the photo upright, and its focal length from the EXIF if it survived.
2. **cards**: `findCards`. No card, a card cut off, or a photo too small
   (under 45 px a cm: a tile is 60) ends it here.
3. **exposure**: the cloth blown out, a shadow (a 4 cm patch over 15% darker
   than the light's smooth fall-off), or the card's squares unreadable ends it here.
4. **lattice**: the print's two repeat steps, roughly, in photo px. Along is
   the near-vertical step the rest of the lattice backs (`--length across` if
   the cloth's length runs across the photo as shown).
5. **windows**, **camera**: `cameraFit.mjs`, as `camera.mjs`. Each card's
   print size is measured against the cloth. When they disagree, the larger
   is trusted (a card printed "fit to page" comes out smaller, never larger),
   and it says so.
6. **repeat**: `findRepeat` on the straightened cloth, with its scores. Over 5%
   from the camera's own repeat, the photo is turned down; over 1%, flagged.
7. **tile**: cut where the cloth agrees best with its twins one repeat away
   (a fleck, a fold or a ruler has no twin), as `oblong.mjs` cuts it.
8. **colour**: from the card's white and light grey. The light is read from
   the white less the grey, which cancels the paper's shine; a channel
   where the white is blown is read from the grey. The squares are pinned to
   how IMG_2595 showed them (its colour was checked against the cloth):
   `--pin <photo>` remakes the pin.
9. **checks**: the bands check, as `realBands.test.ts`.

Without lens data, the focal length is taken as 26 mm in 35 mm terms (a
phone's main camera). Only the camera fit uses it, and photographed nearly
straight down it barely matters: `--sweep` refits at 20 to 35 mm. Past 10° of
tilt without lens data, the photo is turned down. The run writes no
metadata into what it makes (no location).

## A photo no card can set: the camera

```
node tools/fabric-import/camera.mjs <photo> --across dx,dy --along dx,dy [--ruler x0,y0,x1,y1]... [--card x,y,x,y,x,y,x,y]... [--not x0,y0,x1,y1]... [--scale px] [--f px]
```

A card's corners straighten the photo near the card. Far from it, a phone
held a degree or two off flat changes the scale by several per cent
(IMG_2610: 7% from its top to its bottom), and a card printed off 100%
scales everything with it. `camera.mjs` fits the phone's camera to the
whole photo instead: the print's own repeat, measured window by window all
over it, shows how the scale changes; the rulers' millimetre ticks, or else
the cards, give the scale itself. The focal length comes from the photo's
EXIF.

Give it the photo (under `fabric-photos/`), roughly the repeat's two steps
in photo px (one repeat across, one down, within 12%), two points on each
clear ruler's tick edge, clicks near each card's four corners, and the
rectangles that are not cloth. It prints the tilt, the height, the repeat
with its error, how well each ruler and each card agree with the fit (a
card printed off 100% shows its `printedAt`; one not lying flat says so),
and last the fields for the record's `source`: `homography`, `orient`
"along", `notCloth` and `camera`. With `homography` in the record,
`repeat.mjs` and `oblong.mjs` straighten the photo by it in place of the
card (`modelOf` in `core.mjs`). Save the fabric once on the import page
first, so that it has a record.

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
the photo. The record's `notCloth` rectangles (photo px) are always left
out: `camera.mjs` writes them for the cards, the rulers and any cloth off
the board. For a print it ends with the `oblong.mjs` command for the tile.
`--selftest` runs it on cloth made to order: plain, both stripes, an offset
print, a half drop, a photo too short, and a card lying on the cloth.

## One true print repeat: oblong, offset tiles

The page makes square tiles. A print whose repeat is not square, or whose
repeats across are offset along the length, gets a tile of one true repeat
from `oblong.mjs`, after the fabric has been saved once:

```
node tools/fabric-import/oblong.mjs <id> <across> <along> <shift> <out.webp> [preview.png] [--clear u0,v0,u1,v1] [--at u,v] [--overlap cm] [--color #RRGGBB]
```

The numbers come from `repeat.mjs` (above). It uses the record's photo, card
or tape (or fitted camera), orient and colour gains. `--clear` is the cloth
it may take from, a rectangle in the tile's cm that keeps clear of the card,
the tape and the ruler. `--at` is the tile's corner (by default, just inside
the clear corner). `--overlap` is the band the seams are found in (0.5 cm by
default): with cloth to spare, 1 cm lets a seam go round a flower.
`--color` brings the tile's mean to that colour in place of the record's
gains, and prints the gains it used: for a new photo of a fabric whose
colour is kept until it is checked against the cloth. Once a tile is saved,
the record keeps all of them (`source.oblong`, `source.gains`), and a run
without them makes the same tile again, byte for byte. The tile is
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
