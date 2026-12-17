# WebKit app check

The app check in WebKit, Safari's engine, on an iPhone profile. It runs before
every release: every page in Arabic and English, light and dark, plus the
phone visualizer's main steps.

It has its own `package.json`, so Playwright and its browsers stay out of the
site's dependencies and the site's build doesn't change.

## Setup (once)

```sh
cd tools/webkit-check
npm ci
npx playwright install webkit
```

`deskviz.mjs` drives Microsoft Edge (`channel: "msedge"`), so Edge must be installed.

## Running the app check

Check a production build, not the dev server. A dev server compiles each page
the first time it opens, and that can fail checks on its own.

```sh
npm run build
npx next start -p 3100
# in another terminal:
cd tools/webkit-check
node appcheck.mjs http://localhost:3100 <outDir>
```

Run it alone. While `npm run check:garments` is also running, the phone's
«تراجع» (undo) and «تأكيد» (confirm) steps fail just from the machine being
busy.

The number of fabrics is written into `appcheck.mjs` (68 today). Each new real
fabric adds one.

## The other files

| File | What it does |
| --- | --- |
| `mobileshare.mjs <base> <outDir>` | Sharing from the phone visualizer, on an iPhone 13 and an SE, in Arabic and English |
| `undoprobe.mjs <base>` | Times the undo toast after a sheet closes: when the toast comes, the longest gap between drawn frames, when the tap lands and when the toast goes. With `WAIT=1` nothing is tapped, and it says how long the toast stayed once the figure was drawn again |
| `deskviz.mjs <base> <outDir>` then `diff.mjs <before> <after>` | Desktop visualizer screenshots from two builds, compared pixel by pixel |
| `png.mjs` | A small PNG reader for the black-box and pixel checks |

## Limits

WebKit on Windows isn't iPhone Safari:

- It doesn't reproduce iOS compositing bugs.
- It once drew the Cairo font's Arabic unjoined, so judge Arabic lettering in Edge.
- Playwright runs it without GPU compositing, so a full redraw of the figure can take about 2 s. A real iPhone is much faster.

It's reliable for layout, script errors and painting problems.
