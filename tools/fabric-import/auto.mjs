/*
  The automatic run (2026-12-26, round 2 of the phone fabric plan): one photo
  in; a tile and its draft record out, or a plain reason to take it again.
  No clicks. The same code the laptop tools use, chained:

    1. load     the photo upright, as sRGB; its focal length from the EXIF, if that survived
    2. cards    the printed cards, found (findCards.mjs); too small a photo is turned down here
    3. lattice  the print's two repeat steps, roughly, in photo px: the cloth compared
                with itself (the cards left out), however the cards lie
    4. windows  the repeat measured window by window all over the photo (cameraFit.mjs)
    5. camera   a camera fitted to the windows and the cards: the phone's tilt taken out.
                Each card's print size is measured against the cloth; when they disagree,
                the larger is trusted (a card printed "fit to page" comes out smaller,
                never larger) and that is said
    6. repeat   the repeat found again on the straightened cloth (repeat.mjs), with its scores
    7. tile     cut where the cloth agrees best with its own twins one repeat away (a fleck,
                a fold or a ruler has no twin), the seams found, the light evened (oblong.mjs)
    8. colour   from each card's white and light-grey squares (a blown white falls back to the
                grey); the cloth read beside the card, in the card's own light, and carried to the tile
    9. checks   the bands check (as src/lib/fabrics/realBands.test.ts), the scale's second reading

  Without the lens data: the focal length is taken as a phone's main camera,
  26 mm in 35 mm terms (every iPhone's since the XR, bar the Pro models' 24 mm;
  most Android phones' 23 to 27 mm). Only the camera fit uses it, and there it
  matters little: nearly straight down, the tilt and the focal length trade off
  and the cloth's map comes out almost the same. `--sweep` measures what it
  costs on a photo: the run again at 20, 24, 30 and 35 mm.

  usage: node tools/fabric-import/auto.mjs <photo> [--length down|across] [--no-lens] [--f35 mm] [--out dir] [--sweep]
    --length   which way the cloth's length runs in the photo as it is shown (default: down)
    --no-lens  ignore the photo's EXIF focal length, as if the upload had stripped it
    --f35      the focal length in 35 mm terms, in place of the EXIF's
    --out      where the tile (webp), its preview and the marked photo go
*/
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { applyGains, clippedAt, encode, flatten, hex, loadPhoto, makeCardModel, makeHomographyModel, meanColor, patchMean, photoBounds, rectify, whiteBalance } from "./core.mjs";
import { CARD_V1, cardFromTaps, findCards, focalPx } from "./findCards.mjs";
import { fitCamera, repeatWindows } from "./cameraFit.mjs";
import { correlate, findRepeat } from "./repeat.mjs";
import { cutOblong, previewOf, R as TILE_R } from "./oblong.mjs";

export const F35_STANDIN = 26; // mm in 35 mm terms: a phone's main camera, when the EXIF is gone
const MIN_PX_PER_CM = 45; // the tile is 60 px a cm; a photo under 45 cannot give it
const CARD_TILT = 5; // degrees between a card's plane and the cloth's: cards lying flat read 0.9-1.1, the bent card in IMG_2610 8.1, one held in the hand 22
const SKIN_SHARE = 0.03; // of the card's paper margin: a thumb over its edge covers a centimetre or more of it
const TAP_CHECKER = 0.85; // the card's checkerboard, as well matched as the finder asks of its own cards
const PAPER_MM = 20; // the card's paper reaches this far past its corner squares' centres, with room to spare
const OVERLAP_CM = 1; // the band the tile's seams are found in (the floral's)
const BANDS_LIMIT = 0.03; // as realBands.test.ts
const ROUGH = 0.15; // the rough lattice's bar (see `roughLattice`)
const MIN_WINDOWS = 12; // each way: fewer windows that find the repeat, and the print does not repeat clearly enough to measure
const SHADOW = 0.85; // a 4 cm patch of cloth darker than this share of the light's smooth fall-off is in a shadow
const TILT_NO_LENS = 10; // degrees: past this, a wrong focal length could cost over 0.5% (see the run's report)
/*
  The card's white and light grey as the site shows them, channel by channel
  (linear RGB): pinned once from IMG_2595, whose colour (#BB9960) was checked
  against the cloth in daylight (2026-12-20), by
  `node tools/fabric-import/auto.mjs --pin fabric-01/IMG_2595.jpg` (see `pin`).
*/
const PINNED = { white: [0.4495, 0.4572, 0.4484], grey: [0.1907, 0.172, 0.1931] };

/* ------------------------------------------------------------ the messages */

/** What the run says, in both languages: `retake` turns the photo down, `check` asks for a look before publishing, `info` is for the record. */
export const SAY = {
  noCard: {
    en: () => "No card found. Lay the card flat on the cloth with all four black corner squares in the photo, and take it again.",
    ar: () => "لم يُعثر على البطاقة. يُرجى وضعها مسطّحة على القماش بحيث تظهر مربعاتها السوداء الأربعة في الصورة، ثم إعادة التصوير.",
  },
  cardCut: {
    en: () => "The card is cut off at the edge of the photo. Move it in so all four black corner squares show, and take it again.",
    ar: () => "البطاقة مقطوعة عند حافة الصورة. يُرجى تحريكها إلى الداخل حتى تظهر مربعاتها السوداء الأربعة، ثم إعادة التصوير.",
  },
  tooSmall: {
    en: (v) => `The photo is too small: the cloth shows at ${v.px} pixels a centimetre, and a tile needs at least ${v.min}. Send the photo at full size, or take it closer.`,
    ar: (v) => `الصورة صغيرة جدًا: يظهر القماش بدقة ${v.px} بكسل لكل سنتيمتر، ووحدة النقشة تحتاج ${v.min} على الأقل. يُرجى إرسال الصورة بحجمها الكامل، أو التصوير من مسافة أقرب.`,
  },
  plain: {
    en: () => "This cloth looks plain: no print repeats in it. Plain cloth comes in a later round.",
    ar: () => "يبدو هذا القماش سادة: لا نقشة تتكرر فيه. القماش السادة يأتي في مرحلة لاحقة.",
  },
  noRepeat: {
    en: (v) => `The print's repeat isn't clear in this photo (best match ${v.match}%). Photograph a larger piece of the cloth, flat and in even light.`,
    ar: (v) => `تكرار النقشة غير واضح في هذه الصورة (أفضل تطابق ${v.match}٪). يُرجى تصوير قطعة أكبر من القماش، مفرودة وفي ضوء متساوٍ.`,
  },
  tooShort: {
    en: (v) => `The photo doesn't show the print repeating ${v.way === "along" ? "along the cloth's length" : "across the cloth's width"}: it shows ${v.cm} cm of cloth that way, and a repeat needs room to show twice. Take it from further away, or of a larger piece (35 cm or more each way suits most prints).`,
    ar: (v) => `لا تُظهر الصورة تكرار النقشة ${v.way === "along" ? "على طول القماش" : "على عرض القماش"}: تُظهر ${v.cm} سم من القماش في هذا الاتجاه، والتكرار يحتاج مساحة يظهر فيها مرتين. يُرجى التصوير من مسافة أبعد، أو تصوير قطعة أكبر (٣٥ سم أو أكثر في كل اتجاه تناسب أغلب النقشات).`,
  },
  noRoom: {
    en: () => "There isn't enough clear cloth beside the card for a whole repeat with room round it. Move the card to the cloth's edge, or photograph a larger piece.",
    ar: () => "لا توجد مساحة كافية من القماش الخالي بجانب البطاقة لتكرار كامل مع هامش حوله. يُرجى نقل البطاقة إلى طرف القماش، أو تصوير قطعة أكبر.",
  },
  blown: {
    en: () => "The card's white and grey squares are too bright to read the colour by. Move out of direct light, or tap the card on the screen before taking the photo.",
    ar: () => "مربعا البطاقة الأبيض والرمادي ساطعان جدًا فلا يُقرأ اللون منهما. يُرجى الابتعاد عن الضوء المباشر، أو لمس البطاقة على الشاشة قبل التصوير.",
  },
  dark: {
    en: () => "The photo is too dark to read the colour by. Take it in more light.",
    ar: () => "الصورة معتمة جدًا فلا يُقرأ اللون منها. يُرجى التصوير في ضوء أكثر.",
  },
  bands: {
    en: (v) => `The light is uneven across the cloth: the tile has a band ${v.off}% lighter or darker than the rest (the limit is 3%). Take it again in even light, without your shadow on the cloth.`,
    ar: (v) => `الإضاءة غير متساوية على القماش: في وحدة النقشة شريط أفتح أو أغمق من الباقي بنسبة ${v.off}٪ (الحد ٣٪). يُرجى إعادة التصوير في ضوء متساوٍ ودون أن يقع ظلّك على القماش.`,
  },
  tiltedNoLens: {
    en: (v) => `The phone was held ${v.deg}° off flat, and the photo came without its lens details, which that much tilt needs. Hold the phone flat over the cloth, or send the photo with its details.`,
    ar: (v) => `كان الهاتف مائلًا ${v.deg}° عن الوضع المسطّح، ووصلت الصورة دون بيانات العدسة التي يحتاجها هذا الميل. يُرجى إمساك الهاتف مسطّحًا فوق القماش، أو إرسال الصورة ببياناتها.`,
  },
  cardsDisagree: {
    en: (v) => `The cards disagree: card ${v.b} reads ${v.pct}% smaller than card ${v.a}. Card ${v.a} was used, since a card printed "fit to page" comes out smaller, never larger. Measure card ${v.b}'s printed ruler with a real one.`,
    ar: (v) => `البطاقتان مختلفتان: البطاقة ${v.b} أصغر من البطاقة ${v.a} بنسبة ${v.pct}٪. اعتُمدت البطاقة ${v.a}، لأن البطاقة المطبوعة بخيار «ملاءمة الصفحة» تخرج أصغر لا أكبر. يُرجى قياس المسطرة المطبوعة على البطاقة ${v.b} بمسطرة حقيقية.`,
  },
  cardNotFlat: {
    en: (v) => `Card ${v.k} isn't lying quite flat: its opposite sides differ by ${v.pct}%. Lay it flat next time.`,
    ar: (v) => `البطاقة ${v.k} ليست مسطّحة تمامًا: يختلف ضلعاها المتقابلان بنسبة ${v.pct}٪. يُرجى فردها في المرة القادمة.`,
  },
  repeatsDisagree: {
    en: (v) => `The repeat measured two ways disagrees by ${v.pct}%. Check the tile against the cloth before publishing.`,
    ar: (v) => `يختلف التكرار المقيس بطريقتين بنسبة ${v.pct}٪. يُرجى مقارنة وحدة النقشة بالقماش قبل النشر.`,
  },
  colourCardsDiffer: {
    en: (v) => `The colour reads a little differently by each card (a difference of ${v.dE}, where 2 is just visible). Their average was used.`,
    ar: (v) => `يختلف اللون قليلًا بين البطاقتين (فرق ${v.dE}، والفرق ٢ بالكاد يُرى). اعتُمد متوسطهما.`,
  },
  shadow: {
    en: (v) => `Part of the cloth is ${v.pct}% darker than the light around it: a shadow, or the print's own dark parts. Look at the photo: if it's a shadow, take it again without it.`,
    ar: (v) => `جزء من القماش أغمق من الضوء حوله بنسبة ${v.pct}٪: ظلّ، أو أجزاء داكنة من النقشة نفسها. يُرجى النظر إلى الصورة: إن كان ظلًّا فأعد التصوير دونه.`,
  },
  cardInHand: {
    en: () => "The card seems to be in your hand or not lying flat on the cloth, so the size would come out wrong. Lay it flat on the cloth, take your hand off it, and take the photo again.",
    ar: () => "يبدو أن البطاقة في يدك أو ليست مسطّحة على القماش، فسيخرج المقاس خاطئًا. يُرجى وضعها مسطّحة على القماش ورفع يدك عنها، ثم إعادة التصوير.",
  },
  cardCovered: {
    en: () => "One of the card's corner squares is covered, perhaps by a finger. Lay the card flat on the cloth, take your hand off it, and take the photo again.",
    ar: () => "أحد مربعات البطاقة الأربعة مغطّى، ربما بإصبع. يُرجى وضع البطاقة مسطّحة على القماش ورفع يدك عنها، ثم إعادة التصوير.",
  },
  tapsMissed: {
    en: () => "The four taps didn't find the card. Tap once on each of its four black corner squares, or take the photo again.",
    ar: () => "لم يُعثر على البطاقة من اللمسات الأربع. يُرجى لمس كل مربع من مربعاتها السوداء الأربعة مرة واحدة، أو إعادة التصوير.",
  },
  repeatUnsure: {
    en: (v) => `The print's repeat couldn't be measured surely: two ways of measuring it disagree by ${v.pct}%. Photograph a larger piece, flat and in even light.`,
    ar: (v) => `تعذّر قياس تكرار النقشة بثقة: تختلف طريقتا القياس بنسبة ${v.pct}٪. يُرجى تصوير قطعة أكبر، مفرودة وفي ضوء متساوٍ.`,
  },
  clothBlown: {
    en: (v) => `The cloth itself is too bright in the photo: ${v.pct}% of it is blown out. Move out of direct light, or tap the cloth on the screen before taking the photo.`,
    ar: (v) => `القماش نفسه ساطع جدًا في الصورة: ${v.pct}٪ منه فقد تفاصيله. يُرجى الابتعاد عن الضوء المباشر، أو لمس القماش على الشاشة قبل التصوير.`,
  },
  whiteBlownAll: {
    en: () => "The card's white square is blown out, so the shine on the card couldn't be allowed for. Check the colour against the cloth, or take the photo out of direct light.",
    ar: () => "مربع البطاقة الأبيض ساطع جدًا، فتعذّر حساب لمعان البطاقة. يُرجى مقارنة اللون بالقماش، أو التصوير بعيدًا عن الضوء المباشر.",
  },
  whiteBlown: {
    en: () => "Part of the card's white square is too bright, so that part of the colour was read from its grey square.",
    ar: () => "جزء من مربع البطاقة الأبيض ساطع جدًا، فقُرئ ذلك الجزء من اللون من مربعها الرمادي.",
  },
  unreadable: {
    en: () => "The photo couldn't be read. If it's a HEIC photo, set the iPhone to take JPEG (Settings → Camera → Formats → Most Compatible) and take it again.",
    ar: () => "تعذّرت قراءة الصورة. إن كانت بصيغة HEIC فاضبط الآيفون على التصوير بصيغة JPEG (الإعدادات ← الكاميرا ← التنسيقات ← الأكثر توافقًا)، ثم أعد التصوير.",
  },
  noLens: {
    en: (v) => `The photo came without its lens details: a phone's usual main camera (${v.f35} mm) was assumed. At this photo's tilt (${v.deg}°) that changes the size by under ${v.pct}%.`,
    ar: (v) => `وصلت الصورة دون بيانات العدسة، فافتُرضت كاميرا الهاتف الرئيسية المعتادة (${v.f35} مم). وعند ميل هذه الصورة (${v.deg}°) لا يغيّر ذلك المقاس بأكثر من ${v.pct}٪.`,
  },
};
function say(notes, code, level, v = {}) {
  notes.push({ code, level, en: SAY[code].en(v), ar: SAY[code].ar(v), ...(Object.keys(v).length ? { values: v } : {}) });
}

/* ------------------------------------------------------------ the timing */

async function timed(steps, step, fn) {
  const t0 = performance.now(), c0 = process.cpuUsage();
  const r = await fn();
  const c = process.cpuUsage(c0);
  steps.push({ step, ms: Math.round(performance.now() - t0), cpuMs: Math.round((c.user + c.system) / 1000), peakMB: Math.round(process.resourceUsage().maxRSS / 1024) });
  return r;
}

/* ------------------------------------------------------------- geometry */

/** Whether (x, y) lies in the convex quad `q` (either winding). */
function inQuad(q, x, y) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = q[i], [bx, by] = q[(i + 1) % 4];
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (c !== 0) { if (sign && Math.sign(c) !== sign) return false; sign = Math.sign(c); }
  }
  return true;
}
const lumOf = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const LIN = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));

/** CIEDE2000 between two linear sRGB colours. */
export function deltaE(a, b) {
  const lab = (c) => {
    const [r, g, bl] = c;
    const X = (0.4124 * r + 0.3576 * g + 0.1805 * bl) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * bl, Z = (0.0193 * r + 0.1192 * g + 0.9505 * bl) / 1.08883;
    const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
  };
  const [L1, a1, b1] = lab(a), [L2, a2, b2] = lab(b);
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2, C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (x, y) => { const v = (Math.atan2(y, x) * 180) / Math.PI; return v < 0 ? v + 360 : v; };
  const h1 = h(a1p, b1), h2 = h(a2p, b2);
  const dL = L2 - L1, dC = C2p - C1p;
  let dh = h2 - h1;
  if (C1p * C2p === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh * Math.PI) / 360);
  const Lm = (L1 + L2) / 2, Cpm = (C1p + C2p) / 2;
  let hm = h1 + h2;
  if (C1p * C2p !== 0) hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : hm + 360 < 720 && hm < 360 ? (hm + 360) / 2 : (hm - 360) / 2;
  const T = 1 - 0.17 * Math.cos(((hm - 30) * Math.PI) / 180) + 0.24 * Math.cos((2 * hm * Math.PI) / 180) + 0.32 * Math.cos(((3 * hm + 6) * Math.PI) / 180) - 0.2 * Math.cos(((4 * hm - 63) * Math.PI) / 180);
  const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * Cpm, SH = 1 + 0.015 * Cpm * T;
  const RT = -2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7)) * Math.sin(((60 * Math.exp(-(((hm - 275) / 25) ** 2))) * Math.PI) / 180);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}
export const fromHex = (s) => [0, 1, 2].map((c) => toLinear(parseInt(s.slice(1 + 2 * c, 3 + 2 * c), 16) / 255));

/* ------------------------------------------------------------- the steps */

/** The cards with their maps (card mm → photo px) and their paper (photo px, a quad each). */
function withMaps(found) {
  return found.cards.map((c, i) => {
    const model = makeCardModel(c.corners, CARD_V1.wMm / 10, CARD_V1.hMm / 10);
    const at = (xMm, yMm) => model.toImage(-yMm / 10, xMm / 10);
    const M = PAPER_MM, W = CARD_V1.wMm, H = CARD_V1.hMm;
    const paper = [[-M, -M], [W + M, -M], [W + M, H + M], [-M, H + M]].map(([x, y]) => at(x, y));
    return { ...c, n: i + 1, at, paper };
  });
}

/**
 * Two or three of the card's corner squares found, of one size and a card's
 * side or diagonal apart, and no card: where its missing corners would lie
 * says why. Off the photo: the photo cut the card off ("cut"); all inside it:
 * a finger or the hand covers them ("covered"). Three squares fix the fourth
 * corner; two leave it either side, and "cut" wins if either way leaves the
 * photo. Only among few candidates: a print's dark dots give dozens (then it
 * is simply "no card", null).
 */
function partCard(img, candidates) {
  if (candidates.length < 2 || candidates.length > 6) return null;
  const { wMm: W, hMm: H, squareMm } = CARD_V1;
  const D = Math.hypot(W, H);
  const inPhoto = ([x, y]) => x >= 0 && y >= 0 && x < img.w && y < img.h;
  const alike = (a, b) => Math.max(a.side, b.side) / Math.min(a.side, b.side) <= 1.25;
  const mmOf = (...cs) => cs.reduce((t, c) => t + c.side, 0) / cs.length / squareMm; // px a mm
  const near = (d, want) => Math.abs(d - want) < 0.12 * want;
  const n = candidates.length;
  /* three squares, a right angle at one of them: the fourth corner lies opposite it */
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (let k = j + 1; k < n; k++) {
        if (i === j || i === k) continue;
        const a = candidates[i], b = candidates[j], c = candidates[k];
        if (!alike(a, b) || !alike(a, c)) continue;
        const mm = mmOf(a, b, c);
        const ab = [b.x - a.x, b.y - a.y], ac = [c.x - a.x, c.y - a.y];
        const lb = Math.hypot(...ab) / mm, lc = Math.hypot(...ac) / mm;
        const cos = (ab[0] * ac[0] + ab[1] * ac[1]) / (lb * lc * mm * mm);
        if (Math.abs(cos) > 0.2 || !((near(lb, W) && near(lc, H)) || (near(lb, H) && near(lc, W)))) continue;
        return inPhoto([b.x + c.x - a.x, b.y + c.y - a.y]) ? "covered" : "cut";
      }
  /* two squares: a side (the other two corners either side of it) or a diagonal (either way round) */
  let found = null;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const a = candidates[i], b = candidates[j];
      if (!alike(a, b)) continue;
      const mm = mmOf(a, b);
      const d = Math.hypot(b.x - a.x, b.y - a.y) / mm;
      const ux = (b.x - a.x) / (d * mm), uy = (b.y - a.y) / (d * mm);
      const ways = [];
      for (const s of [1, -1]) {
        for (const [side, other] of [[W, H], [H, W]]) {
          if (!near(d, side)) continue;
          const o = other * mm * s;
          ways.push([[a.x - uy * o, a.y + ux * o], [b.x - uy * o, b.y + ux * o]]);
        }
        if (near(d, D)) {
          const t = Math.atan2(H, W) * s, co = Math.cos(t), si = Math.sin(t);
          const lx = (ux * co - uy * si) * W * mm, ly = (ux * si + uy * co) * W * mm;
          ways.push([[a.x + lx, a.y + ly], [b.x - lx, b.y - ly]]);
        }
      }
      if (!ways.length) continue;
      if (ways.some((w) => !w.every(inPhoto))) return "cut";
      found = "covered";
    }
  return found;
}

/**
 * Skin on the card's paper: its margin 5 to 7.5 mm past the corner squares'
 * centres, all round, where a thumb holding the card lies (the paper reaches
 * 9-10 mm past them, so the strip never meets the cloth: a red print beside
 * the card can't count). Each point is read against the strip's own median —
 * the paper's colour in this light — and counts as skin where it is clearly
 * redder than yellower, and darker, than the paper. The share of the strip.
 */
function skinOnCard(img, card) {
  const pts = [];
  for (let d = 5; d <= 7.5; d += 1.25) {
    for (let x = -d; x <= CARD_V1.wMm + d; x += 1) pts.push([x, -d], [x, CARD_V1.hMm + d]);
    for (let y = -d + 1; y < CARD_V1.hMm + d; y += 1) pts.push([-d, y], [CARD_V1.wMm + d, y]);
  }
  const px = pts.map(([x, y]) => pixelAt(img, ...card.at(x, y))).filter(Boolean);
  if (px.length < 50) return 0;
  const med = [0, 1, 2].map((c) => {
    const v = px.map((p) => p[c]).sort((a, b) => a - b);
    return Math.max(1e-4, v[Math.floor(v.length / 2)]);
  });
  let skin = 0;
  for (const p of px) {
    const [r, g, b] = p.map((v, c) => v / med[c]);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (r > g && g > b && r - b > 0.25 && r - g > 0.06 && lum > 0.05 && lum < 0.85) skin++;
  }
  return skin / px.length;
}

/** The homography through four point pairs (the plane's own units to photo px). */
function homographyOf(src, dst) {
  const A = [], y = [];
  src.forEach(([u, v], i) => {
    const [X, Y] = dst[i];
    A.push([u, v, 1, 0, 0, 0, -u * X, -v * X]), y.push(X);
    A.push([0, 0, 0, u, v, 1, -u * Y, -v * Y]), y.push(Y);
  });
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [y[c], y[p]] = [y[p], y[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const k = A[r][c] / A[c][c];
      for (let j = c; j < 8; j++) A[r][j] -= k * A[c][j];
      y[r] -= k * y[c];
    }
  }
  const h = y.map((v, i) => v / A[i][i]);
  return [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
}

/** A plane's normal, toward the camera, from its homography: K⁻¹H = [r1 r2 t], the normal r1 × r2 (the principal point at the photo's centre). */
function normalOf(H, f, cx, cy) {
  const col = (j) => [(H[0][j] - cx * H[2][j]) / f, (H[1][j] - cy * H[2][j]) / f, H[2][j]];
  const [a, b] = [col(0), col(1)];
  const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const l = Math.hypot(...n) || 1;
  return n.map((v) => (n[2] < 0 ? -v : v) / l);
}

/** Each card's plane against the cloth's, in degrees: a card held above the cloth, or bent, lies at an angle to it. */
export function cardAngles(cards, M, f, w, h) {
  const cloth = normalOf(M, f, w / 2, h / 2);
  return cards.map((c) => {
    const src = [[0, 0], [CARD_V1.wMm / 10, 0], [CARD_V1.wMm / 10, CARD_V1.hMm / 10], [0, CARD_V1.hMm / 10]];
    const n = normalOf(homographyOf(src, src.map(([x, y]) => c.at(x * 10, y * 10))), f, w / 2, h / 2);
    const cos = Math.min(1, Math.abs(n[0] * cloth[0] + n[1] * cloth[1] + n[2] * cloth[2]));
    return +((Math.acos(cos) * 180) / Math.PI).toFixed(1);
  });
}

/**
 * The print's two repeat steps in photo px, roughly: the photo shrunk to about
 * 9 px a cm, the cards left out, compared with itself moved every way. Along is
 * the shortest clear repeat within 25° of the cloth's length (a roller repeats
 * straight down the length); across, the shortest clear one well off it.
 * Before the photo is straightened its scale changes from place to place (7%
 * from top to bottom in IMG_2610), which blurs a long repeat's match (0.22
 * along there, 0.40 across): so the bar here is low (`ROUGH`). It need only
 * be within 12%; the windows and the repeat on the straightened cloth hold it
 * to the full bar.
 */
function roughLattice(img, onCard, pxPerCm, length) {
  const k = Math.max(1, Math.round(pxPerCm / 9));
  const w = Math.floor(img.w / k), h = Math.floor(img.h / k), R = pxPerCm / k;
  const lum = new Float64Array(w * h), mask = new Uint8Array(w * h);
  const edge = Math.ceil(R / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < k; j++) {
        const row = (y * k + j) * img.w;
        for (let i = 0; i < k; i++) { const o = (row + x * k + i) * 3; s += 0.2126 * LIN[img.data[o]] + 0.7152 * LIN[img.data[o + 1]] + 0.0722 * LIN[img.data[o + 2]]; }
      }
      lum[y * w + x] = s / (k * k);
      mask[y * w + x] = x >= edge && y >= edge && x < w - edge && y < h - edge && !onCard((x + 0.5) * k, (y + 0.5) * k) ? 1 : 0;
    }
  }
  const { ncc, contrast } = correlate({ lum, mask, w, h, R });
  if (contrast < 0.004) return { kind: "plain" };
  const at = new Map();
  const score = (dx, dy) => { const key = dy * 4 * w + dx; if (!at.has(key)) at.set(key, ncc(dx, dy)); return at.get(key); };
  const peaks = [];
  const from = Math.max(2, Math.round(R)); // a print's repeat is looked for from 1 cm
  for (let dy = 0; dy < h - 1; dy++) {
    for (let dx = -(w - 2); dx < w - 1; dx++) {
      if (dy === 0 && dx <= 0) continue;
      if (Math.hypot(dx, dy) < from) continue;
      const s = score(dx, dy);
      if (!(s >= ROUGH * 0.8)) continue;
      let top = true;
      for (let j = -1; j <= 1 && top; j++) for (let i = -1; i <= 1; i++) { if ((i || j) && score(dx + i, dy + j) > s) { top = false; break; } }
      if (top) peaks.push({ d: [dx, dy], s });
    }
  }
  const best = peaks.reduce((m, p) => Math.max(m, p.s), -Infinity);
  const axis = length === "across" ? [1, 0] : [0, 1];
  const deg = (u, v) => (Math.acos(Math.min(1, Math.abs(u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v))) * 180) / Math.PI;
  const nearest = (list) => {
    const top = list.reduce((m, p) => Math.max(m, p.s), -Infinity);
    return list.filter((p) => p.s >= ROUGH && p.s >= 0.75 * top).sort((p, q) => Math.hypot(...p.d) - Math.hypot(...q.d))[0];
  };
  /*
    Across first: the shortest clear repeat well off the length. Then along: of
    the peaks near the length, the one the lattice backs — a true repeat along
    has its twins one and two repeats across from it too (in IMG_2610 the
    match two across and one along is 0.32, stronger than along's own 0.22),
    while a part of a motif matching itself (2 cm along there, 0.23) has none.
    The nearest of those backed nearly as well as the best: not a multiple.
  */
  const across = nearest(peaks.filter((p) => deg(p.d, axis) > 40));
  const near1 = (dx, dy) => { let m = -Infinity; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = Math.abs(dy + j) < h - 1 && Math.abs(dx + i) < w - 1 ? (dy + j >= 0 ? score(dx + i, dy + j) : score(-dx - i, -dy - j)) : NaN; if (v > m) m = v; } return m; };
  const backing = (b) => {
    const v = [-2, -1, 0, 1, 2].map((m) => near1(Math.round(b.d[0] + m * across.d[0]), Math.round(b.d[1] + m * across.d[1]))).filter(Number.isFinite);
    return v.length >= 3 ? v.reduce((a, x) => a + Math.max(0, x), 0) / v.length : -Infinity;
  };
  const alongs = across ? peaks.filter((p) => deg(p.d, axis) < 25 && p.s >= ROUGH * 0.8 && deg(p.d, across.d) > 40).map((p) => ({ ...p, backing: backing(p) })) : [];
  const topBacking = alongs.reduce((m, p) => Math.max(m, p.backing), -Infinity);
  const along = alongs.filter((p) => p.backing >= 0.8 * topBacking && p.backing >= ROUGH * 0.8).sort((p, q) => Math.hypot(...p.d) - Math.hypot(...q.d))[0];
  const cmOf = (way) => +(((way === "along" ? (length === "across" ? w : h) : length === "across" ? h : w) - 2 * edge) / R).toFixed(0);
  if (!along || !across) {
    const way = !along ? "along" : "across";
    return { kind: Number.isFinite(best) && best >= ROUGH ? "short" : "none", way, cm: cmOf(way), match: Number.isFinite(best) ? Math.round(best * 100) : 0 };
  }
  let al = along.d.map((v) => v * k), ac = across.d.map((v) => v * k);
  if (al[0] * axis[0] + al[1] * axis[1] < 0) al = al.map((v) => -v);
  const phi = Math.atan2(-al[0], al[1]);
  if (ac[0] * Math.cos(phi) + ac[1] * Math.sin(phi) < 0) ac = ac.map((v) => -v);
  return { kind: "print", along0: al, across0: ac, scores: { along: Math.round(along.s * 100), across: Math.round(across.s * 100) }, k };
}

/** The ground's colour: each 1 cm cell's lighter pixels (60th to 95th by luminance), averaged over the cells (as `flatten` reads it). */
function groundOf(img, cells) {
  const sum = [0, 0, 0];
  let n = 0;
  for (const px of cells) {
    if (px.length < 12) continue;
    px.sort((a, b) => lumOf(a) - lumOf(b));
    const keep = px.slice(Math.floor(px.length * 0.6), Math.ceil(px.length * 0.95));
    const m = [0, 0, 0];
    for (const p of keep) for (let c = 0; c < 3; c++) m[c] += p[c] / keep.length;
    for (let c = 0; c < 3; c++) sum[c] += m[c];
    n++;
  }
  return n ? sum.map((v) => v / n) : null;
}
const pixelAt = (img, x, y) => {
  const i = Math.round(x - 0.5), j = Math.round(y - 0.5);
  if (i < 0 || j < 0 || i >= img.w || j >= img.h) return null;
  const o = (j * img.w + i) * 3;
  return [LIN[img.data[o]], LIN[img.data[o + 1]], LIN[img.data[o + 2]]];
};

/**
 * Shadows: the cloth's light, 4 cm patch by 4 cm patch (each patch's lighter
 * pixels, 80th to 95th by luminance: the ground, not the print), against a
 * smooth fall-off fitted to them all (a quadratic in log light: a window's
 * light across the cloth, as in IMG_2610, fits it). Returns the share of
 * patches darker than `SHADOW` of the fall-off, and the darkest's share.
 */
function shadeOf(img, onCard, pxPerCm) {
  const cell = Math.round(4 * pxPerCm), step = Math.max(2, Math.round(pxPerCm / 6));
  const pts = [];
  for (let y0 = 0; y0 + cell <= img.h; y0 += cell) for (let x0 = 0; x0 + cell <= img.w; x0 += cell) {
    const v = [];
    for (let y = y0; y < y0 + cell; y += step) for (let x = x0; x < x0 + cell; x += step) {
      if (onCard(x, y)) continue;
      const o = (y * img.w + x) * 3;
      v.push(0.2126 * LIN[img.data[o]] + 0.7152 * LIN[img.data[o + 1]] + 0.0722 * LIN[img.data[o + 2]]);
    }
    if (v.length < 0.8 * (cell / step) ** 2) continue;
    v.sort((a, b) => a - b);
    let g = 0;
    const lo = Math.floor(v.length * 0.8), hi = Math.ceil(v.length * 0.95);
    for (let i = lo; i < hi; i++) g += v[i] / (hi - lo);
    pts.push({ x: (x0 + cell / 2) / img.w - 0.5, y: (y0 + cell / 2) / img.h - 0.5, l: Math.log(Math.max(1e-4, g)) });
  }
  if (pts.length < 12) return { darkShare: 0, darkest: 1, patches: pts.length };
  /* least squares, refitted once without the patches far below it (the shadow itself should not bend the fall-off) */
  const fitOf = (use) => {
    const A = Array.from({ length: 6 }, () => new Array(7).fill(0));
    for (const p of use) {
      const f = [1, p.x, p.y, p.x * p.x, p.x * p.y, p.y * p.y];
      for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) A[i][j] += f[i] * f[j]; A[i][6] += f[i] * p.l; }
    }
    for (let c = 0; c < 6; c++) {
      let piv = c;
      for (let r = c + 1; r < 6; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      [A[c], A[piv]] = [A[piv], A[c]];
      for (let r = 0; r < 6; r++) { if (r === c) continue; const k = A[r][c] / A[c][c]; for (let j = c; j < 7; j++) A[r][j] -= k * A[c][j]; }
    }
    const b = A.map((row, i) => row[6] / row[i]);
    return (p) => b[0] + b[1] * p.x + b[2] * p.y + b[3] * p.x * p.x + b[4] * p.x * p.y + b[5] * p.y * p.y;
  };
  let fit = fitOf(pts);
  fit = fitOf(pts.filter((p) => p.l - fit(p) > Math.log(SHADOW)));
  const ratio = pts.map((p) => Math.exp(p.l - fit(p)));
  const dark = ratio.filter((r) => r < SHADOW);
  return { darkShare: +(dark.length / pts.length).toFixed(3), darkest: +Math.min(...ratio).toFixed(3), patches: pts.length };
}

/** Which channels are blown in the patch: over a fifth of its pixels at 250 or more in that channel. */
function clippedChannels(img, x, y, r) {
  let n = 0;
  const over = [0, 0, 0];
  for (let j = Math.round(y - r); j <= Math.round(y + r); j++) {
    for (let i = Math.round(x - r); i <= Math.round(x + r); i++) {
      if (i < 0 || j < 0 || i >= img.w || j >= img.h) continue;
      const o = (j * img.w + i) * 3;
      n++;
      for (let c = 0; c < 3; c++) if (img.data[o + c] >= 250) over[c]++;
    }
  }
  return over.map((v) => v > n / 5);
}

/** One card's colour squares and the cloth's ground round it (2 to 4.5 cm past its paper, in its light). */
function readCard(img, card, onCard) {
  const r = Math.max(4, card.pxPerCm * 0.25);
  const read = (name) => {
    const [x, y] = card.at(...CARD_V1.patches[name]);
    const mean = patchMean(img, x, y, r);
    return { name, at: [+x.toFixed(1), +y.toFixed(1)], mean, clipped: clippedAt(img, x, y, r), clippedCh: clippedChannels(img, x, y, r), dark: lumOf(mean) < 0.03 };
  };
  const patches = [read("white"), read("lightGrey")];
  const cells = new Map();
  const M = PAPER_MM, W = CARD_V1.wMm, H = CARD_V1.hMm;
  for (let y = -M - 25; y <= H + M + 25; y += 1) {
    for (let x = -M - 25; x <= W + M + 25; x += 1) {
      if (x > -M - 2 && x < W + M + 2 && y > -M - 2 && y < H + M + 2) continue;
      const [px, py] = card.at(x, y);
      if (onCard(px, py)) continue;
      const p = pixelAt(img, px, py);
      if (!p) continue;
      const key = `${Math.floor(x / 10)},${Math.floor(y / 10)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(p);
    }
  }
  return { patches, near: groundOf(img, [...cells.values()]) };
}

/**
 * The light on one card, channel by channel, and so the cloth beside it as
 * the site shows it. Each square reads (its own shade + shine) × the light:
 * paper catches a little of the light as shine, the same on the white and the
 * grey (in IMG_2610 the grey read 22% brighter than in IMG_2595 while the
 * white did not move). So the light is read from the white less the grey,
 * which the shine cancels out of; the shine from what is left. A channel
 * where the white is blown (IMG_2610's blue) is read from the grey and that
 * shine. Null when neither square can be read.
 */
function cardColour(reading) {
  const white = reading.patches.find((p) => p.name === "white"), grey = reading.patches.find((p) => p.name === "lightGrey");
  if (!reading.near || grey.dark) return null;
  const L = [null, null, null], shine = [];
  for (let c = 0; c < 3; c++) {
    if (white.clippedCh[c] || grey.clippedCh[c]) continue;
    const d = (white.mean[c] - grey.mean[c]) / (PINNED.white[c] - PINNED.grey[c]);
    if (!(d > 0)) continue;
    L[c] = d;
    shine.push(grey.mean[c] / d - PINNED.grey[c]);
  }
  const sh = shine.length ? Math.max(0, Math.min(0.25, shine.reduce((a, b) => a + b, 0) / shine.length)) : 0;
  for (let c = 0; c < 3; c++) {
    if (L[c] !== null) continue;
    if (!grey.clippedCh[c]) L[c] = grey.mean[c] / (PINNED.grey[c] + sh);
    else if (!white.clippedCh[c]) L[c] = white.mean[c] / (PINNED.white[c] + sh);
    else return null;
  }
  return { light: L, shine: +sh.toFixed(4), fromBoth: shine.length, ground: reading.near.map((v, c) => v / L[c]) };
}

/** Each row's and each column's mean brightness, smoothed over 2.5 cm and wrapping: the worst departure from the mean (as realBands.test.ts). */
async function bandsOf(webp, cmPerPixel) {
  const { data, info } = await sharp(webp).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const rows = new Float64Array(h), cols = new Float64Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3, Y = 0.2126 * LIN[data[i]] + 0.7152 * LIN[data[i + 1]] + 0.0722 * LIN[data[i + 2]];
    rows[y] += Y / w; cols[x] += Y / h;
  }
  const worst = (p) => {
    const n = p.length, r = Math.round(2.5 / cmPerPixel / 2);
    const sm = Array.from(p, (_, i) => { let s = 0; for (let d = -r; d <= r; d++) s += p[(((i + d) % n) + n) % n]; return s / (2 * r + 1); });
    const mean = sm.reduce((a, b) => a + b, 0) / n;
    return sm.reduce((m, v) => (Math.abs(v / mean - 1) > Math.abs(m) ? v / mean - 1 : m), 0);
  };
  return { rows: +worst(rows).toFixed(4), cols: +worst(cols).toFixed(4) };
}

/**
 * Where to cut: the tile's footprint (with its overlap and shift) and a margin
 * of 1 cm all round must be clear cloth; of those places, the one where the
 * cloth agrees best with its twins one repeat away each way.
 */
function placeTile(cloth, rep) {
  const { lum, mask, w, h, R } = cloth;
  const t = rep.shift / rep.across;
  const sh = (rep.across + OVERLAP_CM) * t;
  const fw = Math.ceil((rep.across + OVERLAP_CM) * R), fh = Math.ceil((rep.along + OVERLAP_CM + Math.abs(sh)) * R), mg = Math.ceil(R);
  /* the cloth less its slow light: each px less its 2 cm neighbourhood's mean */
  const box = Math.round(R);
  const S = new Float64Array((w + 1) * (h + 1)), Sm = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = (y + 1) * (w + 1) + x + 1;
    S[o] = S[o - 1] + S[o - w - 1] - S[o - w - 2] + (mask[i] ? lum[i] : 0);
    Sm[o] = Sm[o - 1] + Sm[o - w - 1] - Sm[o - w - 2] + mask[i];
  }
  const sumIn = (T, x0, y0, x1, y1) => T[y1 * (w + 1) + x1] - T[y0 * (w + 1) + x1] - T[y1 * (w + 1) + x0] + T[y0 * (w + 1) + x0];
  const hp = new Float64Array(w * h);
  let spread = 0, nSpread = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!mask[i]) continue;
    const x0 = Math.max(0, x - box), y0 = Math.max(0, y - box), x1 = Math.min(w, x + box + 1), y1 = Math.min(h, y + box + 1);
    const n = sumIn(Sm, x0, y0, x1, y1);
    hp[i] = lum[i] - sumIn(S, x0, y0, x1, y1) / n;
    spread += hp[i] * hp[i]; nSpread++;
  }
  spread = Math.sqrt(spread / Math.max(1, nSpread));
  /* each px against its twins one repeat away (across with the shift, and along), where they are cloth */
  const steps = [[rep.across, rep.shift], [-rep.across, -rep.shift], [0, rep.along], [0, -rep.along]].map(([u, v]) => [Math.round(u * R), Math.round(v * R)]);
  const D = new Float64Array((w + 1) * (h + 1)), Dn = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = (y + 1) * (w + 1) + x + 1;
    let d = 0, n = 0;
    if (mask[i]) for (const [dx, dy] of steps) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h || !mask[Y * w + X]) continue;
      d += Math.abs(hp[i] - hp[Y * w + X]); n++;
    }
    D[o] = D[o - 1] + D[o - w - 1] - D[o - w - 2] + (n ? d / n : 0);
    Dn[o] = Dn[o - 1] + Dn[o - w - 1] - Dn[o - w - 2] + (n ? 1 : 0);
  }
  let best = null;
  for (let y0 = mg; y0 + fh + mg <= h; y0 += 2) {
    for (let x0 = mg; x0 + fw + mg <= w; x0 += 2) {
      if (sumIn(Sm, x0 - mg, y0 - mg, x0 + fw + mg, y0 + fh + mg) < (fw + 2 * mg) * (fh + 2 * mg)) continue;
      const n = sumIn(Dn, x0, y0, x0 + fw, y0 + fh);
      if (n < 0.5 * fw * fh) continue;
      const score = sumIn(D, x0, y0, x0 + fw, y0 + fh) / n / spread;
      if (!best || score < best.score) best = { x0, y0, score };
    }
  }
  if (!best) return null;
  const u = cloth.u0 + best.x0 / R, vTop = cloth.v0 + best.y0 / R;
  const at = { u: +u.toFixed(2), v: +(vTop - Math.min(0, sh)).toFixed(2) };
  const clear = { u0: +(u - 1).toFixed(2), v0: +(vTop - 1).toFixed(2), u1: +(u + fw / R + 1).toFixed(2), v1: +(vTop + fh / R + 1).toFixed(2) };
  return { at, clear, twinScore: +best.score.toFixed(3) };
}

/* ---------------------------------------------------------------- the run */

/*
  The run in steps (2026-12-29, phone fabric round 4). The phone page runs one
  step a call, each well inside a server's time limit, and keeps the run
  between calls. So a run is plain data (`run`, kept as JSON: what it says and
  measured, and in `run.kept` what a later step needs), and a step makes what
  it needs that isn't plain (the photo, the cards' maps) in `ctx`, anew each
  call. The laptop's `autoRun` keeps one `ctx` for the whole run, so there the
  photo is loaded once and the run is what it was, number for number.

  The cheap checks come first: no card, too small a photo, the cloth blown out
  or in shadow, the card's squares unreadable — all answered in the first step,
  in a second or two; a plain cloth or a print with no clear repeat in the
  second, a few seconds more. The long step (the windows, about 40 s on the
  laptop) comes only then.
*/
export const STEPS = ["check", "lattice", "windows", "camera", "repeat", "tile"];
const WEIGHT = { retake: 0, check: 1, info: 2 };
const byLevel = (a, b) => WEIGHT[a.level] - WEIGHT[b.level];

/**
 * @typedef {{ code: string, level: "retake" | "check" | "info", en: string, ar: string, values?: Record<string, unknown> }} RunNote
 * @typedef {{ opts: { lens: boolean, f35: number | null, length: string }, verdict: string, next: string | null, notes: RunNote[], steps: { step: string, ms: number, cpuMs: number, peakMB: number }[], kept: Record<string, any>, [more: string]: any }} Run
 */
/**
 * A run before its first step. `length`: which way the cloth's length runs in the photo as it is shown ("down" or "across");
 * `taps`: the card's four corners tapped on the photo (photo px, upright), where the finder missed it.
 * @param {{ lens?: boolean, f35?: number | null, length?: string, taps?: [number, number][] | null }} [opts]
 * @returns {Run}
 */
export function newRun({ lens = true, f35 = null, length = "down", taps = null } = {}) {
  return { opts: { lens, f35, length, ...(taps ? { taps } : {}) }, verdict: "running", next: STEPS[0], notes: [], steps: [], kept: {} };
}

/**
 * The run again from its second step, the first step's findings kept: for when
 * the user says the cloth's length runs the other way (the rough repeat, and
 * all that follows from it, is measured along the length).
 */
export function rerunFrom(run, opts = {}) {
  const k = run.kept ?? {};
  if (!k.colour) throw new Error("the run has not passed its first step");
  const first = new Set(["load", "cards", "exposure"]);
  return {
    opts: { ...run.opts, ...opts }, verdict: "running", next: STEPS[1], notes: [], steps: run.steps.filter((s) => first.has(s.step)),
    photo: run.photo, cards: run.cards, light: run.light,
    kept: { f: k.f, found: k.found, most: k.most, colour: k.colour, notCloth: k.notCloth },
  };
}

function turnDown(run, code, v) {
  say(run.notes, code, "retake", v);
  run.verdict = "retake";
  run.next = null;
  run.notes.sort(byLevel);
}

/** The photo, once a call. */
async function photoOf(input, ctx) {
  if (!ctx.img) ctx.img = await loadPhoto(input);
  return ctx.img;
}
/** The cards with their maps, from their corners as the run keeps them. */
function cardsOf(run, ctx) {
  if (!ctx.cards) {
    ctx.cards = withMaps({ cards: run.kept.found });
    ctx.onCard = (x, y) => ctx.cards.some((c) => inQuad(c.paper, x, y));
  }
  return ctx.cards;
}
const fitArgsOf = (run, ctx) => {
  const cards = cardsOf(run, ctx);
  return { windows: run.kept.windows, across0: run.kept.lat.across0, along0: run.kept.lat.along0, cards: cards.map((c) => c.corners), f: run.kept.f, scale0: cards[0].pxPerCm, relative: true, refCard: 0 };
};

const STEP = {
  /* 1–2. load, the cards and the light: all that a second or two can turn down */
  async check(run, input, ctx) {
    const { lens, f35 } = run.opts;
    const loaded = await timed(run.steps, "load", async () => {
      const img = await loadPhoto(input).catch(() => null);
      if (!img) return null;
      const exif = lens ? await focalPx(input, img) : null;
      const diag = Math.hypot(img.w, img.h) / 43.27;
      const f = f35 ? f35 * diag : exif ?? F35_STANDIN * diag;
      return { img, f, focalFrom: f35 ? `given, ${f35} mm` : exif ? "the photo's EXIF" : `none in the photo: ${F35_STANDIN} mm assumed` };
    });
    if (!loaded) return turnDown(run, "unreadable");
    const { img, f, focalFrom } = loaded;
    ctx.img = img;
    run.photo = { w: img.w, h: img.h, focalPx: +f.toFixed(1), focalFrom };
    run.kept.f = f;

    const found = await timed(run.steps, "cards", () => {
      const f = findCards(img);
      if (!run.opts.taps) return f;
      /* the card from the user's four taps, where the finder missed it: each snapped to the nearest square (a card the shop's lights greyed too) */
      const c = cardFromTaps(img, run.opts.taps, f.candidates);
      return { ...f, cards: c.checker >= TAP_CHECKER ? [{ ...c, hollowFound: false }] : [] };
    });
    if (!found.cards.length) return turnDown(run, run.opts.taps ? "tapsMissed" : ({ cut: "cardCut", covered: "cardCovered" })[partCard(img, found.candidates)] ?? "noCard");
    run.kept.found = found.cards.map(({ corners, pxPerCm, hollowFound, checker }) => ({ corners, pxPerCm, hollowFound, checker }));
    const cards = cardsOf(run, ctx);
    run.cards = cards.map((c) => ({ card: c.n, corners: c.corners, pxPerCm: c.pxPerCm, checker: c.checker, whiteCornerSeen: c.hollowFound }));
    const most = Math.max(...cards.map((c) => c.pxPerCm));
    run.kept.most = most;
    if (most < MIN_PX_PER_CM) return turnDown(run, "tooSmall", { px: Math.round(most), min: MIN_PX_PER_CM });
    /* a hand on a card: skin on its paper margin */
    const skin = cards.map((c) => skinOnCard(img, c));
    run.cards.forEach((c, i) => (c.skinPct = +(skin[i] * 100).toFixed(1)));
    if (skin.some((v) => v > SKIN_SHARE)) return turnDown(run, "cardInHand");
    const onCard = ctx.onCard;
    /* the light, before the long steps: the cloth blown out, or the card's squares unreadable */
    const colour = await timed(run.steps, "exposure", () => {
      let n = 0, blown = 0;
      for (let y = 2; y < img.h; y += 4) for (let x = 2; x < img.w; x += 4) {
        if (onCard(x, y)) continue;
        const o = (y * img.w + x) * 3;
        n++;
        if (img.data[o] >= 250 || img.data[o + 1] >= 250 || img.data[o + 2] >= 250) blown++;
      }
      const readings = cards.map((c) => readCard(img, c, onCard));
      return { blownShare: blown / Math.max(1, n), readings, per: readings.map(cardColour), shade: shadeOf(img, onCard, most) };
    });
    if (colour.blownShare > 0.1) return turnDown(run, "clothBlown", { pct: Math.round(colour.blownShare * 100) });
    run.light = colour.shade;
    /* a warning for the review, not a retake: the print's own dark parts read as shadow too (a jacquard's bands, satin between lace) */
    if (colour.shade.darkShare > 0.04) say(run.notes, "shadow", "check", { pct: Math.round((1 - colour.shade.darkest) * 100) });
    if (!colour.per.some(Boolean)) {
      const all = colour.readings.flatMap((r) => r.patches);
      return turnDown(run, all.every((p) => p.clippedCh.every(Boolean)) ? "blown" : "dark");
    }
    run.kept.colour = { readings: colour.readings, per: colour.per };
    run.kept.notCloth = cards.map((c) => [Math.min(...c.paper.map((p) => p[0])), Math.min(...c.paper.map((p) => p[1])), Math.max(...c.paper.map((p) => p[0])), Math.max(...c.paper.map((p) => p[1]))]);
    run.next = "lattice";
  },

  /* 3. the print's two repeat steps, roughly */
  async lattice(run, input, ctx) {
    const img = await photoOf(input, ctx);
    cardsOf(run, ctx);
    const lat = await timed(run.steps, "lattice", () => roughLattice(img, ctx.onCard, run.kept.most, run.opts.length));
    if (lat.kind === "plain") return turnDown(run, "plain");
    if (lat.kind === "short") return turnDown(run, "tooShort", { way: lat.way, cm: lat.cm });
    if (lat.kind !== "print") return turnDown(run, "noRepeat", { match: lat.match });
    run.kept.lat = lat;
    run.next = "windows";
  },

  /* 4. the repeat window by window all over the photo: the long step */
  async windows(run, input, ctx) {
    const img = await photoOf(input, ctx);
    const lat = run.kept.lat;
    const { windows, win } = await timed(run.steps, "windows", () => repeatWindows(img, { across0: lat.across0, along0: lat.along0, notCloth: run.kept.notCloth }));
    const each = ["across", "along"].map((kind) => windows.filter((q) => q.kind === kind).length);
    run.lattice = { across0: lat.across0.map(Math.round), along0: lat.along0.map(Math.round), match: lat.scores, windows: { across: each[0], along: each[1], size: win } };
    if (Math.min(...each) < MIN_WINDOWS) return turnDown(run, "noRepeat", { match: Math.min(lat.scores.across, lat.scores.along) });
    run.kept.windows = windows;
    run.next = "camera";
  },

  /* 5. the camera, fitted to the windows and the cards */
  async camera(run, input, ctx) {
    const img = await photoOf(input, ctx);
    const fit = await timed(run.steps, "camera", () => fitCamera(img, fitArgsOf(run, ctx)));
    /* each card's print size against the cloth: its sides' average (as camera.mjs reports it; for the bent card in IMG_2610 it agrees with the rulers to 0.02%) */
    const S = fit.camera.cards.map((c) => c.printedAt);
    const ref = S.indexOf(Math.max(...S));
    const k = S[ref];
    /* lengths in the trusted card's cm: the cloth's map scaled so */
    const M = fit.M.map((row) => [row[0] * k, row[1] * k, row[2]]);
    const model = makeHomographyModel(M);
    const tilt = fit.camera.tiltDeg;
    run.camera = {
      focalPx: fit.camera.focalPx, tiltDeg: tilt, heightCm: +(fit.camera.heightCm / k).toFixed(2), pxPerCmAtCentre: +model.a.toFixed(2),
      windows: { used: fit.windows.length, of: run.kept.windows.length, size: run.lattice.windows.size, leftOut: fit.dropped.length, rmsPx: [fit.camera.windows.across.rms, fit.camera.windows.along.rms] },
      repeat: { acrossCm: +(fit.p.A / k).toFixed(3), shiftCm: +(fit.p.s / k).toFixed(3), alongCm: +(fit.p.L / k).toFixed(3) },
      cards: fit.camera.cards.map((c, i) => ({ card: c.card, printedAt: +(S[i] / k).toFixed(4), flat: c.flat, sidesCm: c.sidesCm.map((v) => +(v / k).toFixed(3)), cornerDeg: c.cornerDeg })),
      trusted: ref + 1,
    };
    run.kept.M = M;
    run.kept.ref = ref;
    /* a card held above the cloth, or bent, lies at an angle to it: with every card over 5° there is none to trust (one lying flat vouches for the rest, as card B does for the bent card A in IMG_2610, a check below) */
    const angles = cardAngles(cardsOf(run, ctx), M, run.kept.f, img.w, img.h);
    run.camera.cards.forEach((c, i) => (c.offClothDeg = angles[i]));
    if (angles.every((a) => a > CARD_TILT)) return turnDown(run, "cardInHand");
    if (model.a < MIN_PX_PER_CM) return turnDown(run, "tooSmall", { px: Math.round(model.a), min: MIN_PX_PER_CM });
    if (run.photo.focalFrom.startsWith("none") && tilt > TILT_NO_LENS) return turnDown(run, "tiltedNoLens", { deg: Math.round(tilt) });
    if (run.cards.length > 1) {
      const lo = S.indexOf(Math.min(...S));
      const off = 1 - S[lo] / k;
      if (off > 0.02) say(run.notes, "cardsDisagree", "check", { a: ref + 1, b: lo + 1, pct: +(off * 100).toFixed(1) });
    }
    fit.camera.cards.forEach((c) => {
      if (c.flat) return;
      const [t, b, l, r] = c.sidesCm;
      say(run.notes, "cardNotFlat", "check", { k: c.card, pct: +(Math.max(Math.abs(t / b - 1), Math.abs(l / r - 1)) * 100).toFixed(1) });
    });
    run.next = "repeat";
  },

  /* 6. the repeat, on the straightened cloth; and where to cut the tile */
  async repeat(run, input, ctx) {
    const img = await photoOf(input, ctx);
    cardsOf(run, ctx);
    const onCard = ctx.onCard;
    const model = makeHomographyModel(run.kept.M);
    const cloth = await timed(run.steps, "repeat", () => {
      const b = photoBounds(img, model, "along");
      const Wcm = b.u1 - b.u0, Hcm = b.v1 - b.v0;
      const R = Math.min(10, 500 / Math.max(Wcm, Hcm));
      const w = Math.round(Wcm * R), h = Math.round(Hcm * R);
      const region = rectify(img, model, "along", b.u0, b.v0, w, h, R, 4);
      /* knots every 4 cm, not the tile's 1.5: on the whole photo the finer fit takes minutes, and the finder takes out light slower than 5 cm itself */
      const { img: even } = flatten(region, { cellPx: Math.max(3, Math.round(R / 2)), knotPx: Math.round(4 * R) });
      const lum = new Float64Array(w * h), mask = new Uint8Array(w * h);
      const edge = 0.5 * model.a;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, o = i * 3;
        lum[i] = 0.2126 * even.data[o] + 0.7152 * even.data[o + 1] + 0.0722 * even.data[o + 2];
        if (!region.inside[i]) continue;
        const [px, py] = model.toImage(b.u0 + (x + 0.5) / R, b.v0 + (y + 0.5) / R);
        mask[i] = px > edge && py > edge && px < img.w - edge && py < img.h - edge && !onCard(px, py) ? 1 : 0;
      }
      const rep = findRepeat({ lum, mask, w, h, R });
      return { lum, mask, w, h, R, u0: b.u0, v0: b.v0, rep };
    });
    const rep = cloth.rep;
    run.repeat = { kind: rep.kind, acrossCm: rep.across, shiftCm: rep.shift, alongCm: rep.along, match: { across: rep.acrossScore, along: rep.alongScore }, shifts: rep.shifts };
    if (rep.kind !== "print" || rep.across === undefined || rep.along === undefined) {
      /* no repeat confirmed: on a piece under 35 cm either way, the likelier reason is that the photo is too small to show it twice (IMG_2595: 20 × 27 cm) */
      const [wCm, hCm] = rep.clearCm ?? [0, 0];
      if (Math.min(wCm, hCm) < 35) return turnDown(run, "tooShort", hCm <= wCm ? { way: "along", cm: Math.round(hCm) } : { way: "across", cm: Math.round(wCm) });
      if (rep.kind === "plain") return turnDown(run, "plain");
      return turnDown(run, rep.across === undefined ? "noRepeat" : "tooShort", rep.across === undefined ? { match: rep.acrossScore ?? 0 } : { way: "along", cm: Math.round(hCm) });
    }
    const twoWays = Math.max(Math.abs(rep.across / run.camera.repeat.acrossCm - 1), Math.abs(rep.along / run.camera.repeat.alongCm - 1));
    if (twoWays > 0.05) return turnDown(run, "repeatUnsure", { pct: Math.round(twoWays * 100) });
    if (twoWays > 0.01) say(run.notes, "repeatsDisagree", "check", { pct: +(twoWays * 100).toFixed(1) });
    const place = placeTile(cloth, rep);
    if (!place) return turnDown(run, "noRoom");
    run.kept.rep = { across: rep.across, along: rep.along, shift: rep.shift };
    run.kept.place = place;
    run.next = "tile";
  },

  /* 7–9. the tile, its colour, the checks */
  async tile(run, input, ctx) {
    const img = await photoOf(input, ctx);
    const model = makeHomographyModel(run.kept.M);
    const { rep, place, colour, ref } = run.kept;
    const cut = await timed(run.steps, "tile", () => cutOblong(img, model, "along", { across: rep.across, along: rep.along, shift: rep.shift, clear: place.clear, at: place.at, overlapCm: OVERLAP_CM }));

    /* colour: from the readings taken before the long steps */
    /* cards that disagree on size are different prints: their inks may differ too, so the trusted card alone sets the colour (in IMG_2610 the misprint read 5.2 off the checked colour's ground, the trusted card 2.4) */
    const split = run.notes.some((n) => n.code === "cardsDisagree");
    const got = (split ? [colour.per[ref]] : colour.per).filter(Boolean);
    if (!got.length) return turnDown(run, "blown");
    if (got.some((g) => !g.fromBoth)) say(run.notes, "whiteBlownAll", "check");
    else if (colour.readings.some((r) => r.patches[0].clipped)) say(run.notes, "whiteBlown", "info");
    const target = [0, 1, 2].map((c) => got.reduce((s, g) => s + g.ground[c], 0) / got.length);
    if (got.length > 1) {
      const dE = Math.max(...got.slice(1).map((g) => deltaE(got[0].ground, g.ground)));
      if (dE > 2) say(run.notes, "colourCardsDiffer", "check", { dE: +dE.toFixed(1) });
    }
    const gains = target.map((v, c) => v / cut.ground[c]);
    const coloured = applyGains(cut.tile, gains);
    const color = hex(meanColor(coloured));

    /* checks */
    const webp = await timed(run.steps, "encode", () => encode(coloured, "webp"));
    const bands = await timed(run.steps, "checks", () => bandsOf(webp, rep.across / cut.NW));
    const worst = Math.max(Math.abs(bands.rows), Math.abs(bands.cols));
    if (worst > BANDS_LIMIT) say(run.notes, "bands", "retake", { off: +(worst * 100).toFixed(1) });
    const tilt = run.camera.tiltDeg;
    if (run.photo.focalFrom.startsWith("none")) {
      /* what a wrong focal length could cost here: the along-to-across error grows as the tilt squared (see the report) */
      const bound = 0.14 * (tilt * Math.PI / 180) ** 2 * 100;
      say(run.notes, "noLens", "info", { f35: F35_STANDIN, deg: +tilt.toFixed(1), pct: +Math.max(0.1, Math.ceil(bound * 10) / 10).toFixed(1) });
    }
    run.notes.sort(byLevel);
    run.verdict = run.notes.some((n) => n.level === "retake") ? "retake" : run.notes.some((n) => n.level === "check") ? "check" : "ready";
    run.kept.gains = gains;
    ctx.tile = { webp, coloured, NW: cut.NW, NH: cut.NH, t: cut.t };
    run.draft = {
      tilePx: cut.NW, tileHeightPx: cut.NH, cmPerPixel: rep.across / cut.NW, shiftCm: rep.shift, color,
      source: {
        orient: "along", homography: run.kept.M.map((row) => row.map((v) => +v.toPrecision(10))),
        auto: {
          made: new Date().toISOString().slice(0, 10),
          camera: run.camera,
          repeat: run.repeat,
          tile: { at: place.at, clear: place.clear, twinScore: place.twinScore, overlapCm: OVERLAP_CM, mismatch: +cut.mismatch.toFixed(4), lightSpread: +cut.spread.toFixed(4), groundBands: { rows: +cut.groundBands.rows.toFixed(4), cols: +cut.groundBands.cols.toFixed(4) }, borrowed: +cut.borrowed.toFixed(4) },
          colour: {
            gains: gains.map((g) => +g.toFixed(6)),
            byCard: colour.readings.map((r, i) => ({ card: i + 1, patches: r.patches.map((p) => ({ name: p.name, at: p.at, read: hex(p.mean), clipped: p.clipped })), clothBeside: r.near ? hex(r.near) : null, ...(colour.per[i] ? { shine: colour.per[i].shine, channelsFromBoth: colour.per[i].fromBoth, groundAsShown: hex(colour.per[i].ground) } : { unread: true }) })),
          },
          bands,
        },
      },
    };
    run.next = null;
  },
};

/**
 * The run's next step on the photo (`input`: its path or its bytes). `ctx`
 * carries the photo and the cards' maps from step to step within one call (or
 * one whole run, on the laptop); after the last step it holds the tile itself
 * (`ctx.tile`: its webp and linear pixels), which is not kept in the run.
 */
export async function runStep(run, input, ctx = {}) {
  if (run.next) await STEP[run.next](run, input, ctx);
  return run;
}

/**
 * The straightened photo round the tile, at the tile's own 60 px a cm and in
 * its colour, for the review: beside the tile, both at their real size.
 * `tileAt`: where the tile's corner lies in it (cm from its top left).
 */
export async function photoView(run, input, ctx = {}, { marginCm = 4 } = {}) {
  const img = await photoOf(input, ctx);
  const model = makeHomographyModel(run.kept.M);
  const b = photoBounds(img, model, "along");
  const { clear, at } = run.kept.place;
  const u0 = Math.max(b.u0, clear.u0 - marginCm), v0 = Math.max(b.v0, clear.v0 - marginCm);
  const u1 = Math.min(b.u1, clear.u1 + marginCm), v1 = Math.min(b.v1, clear.v1 + marginCm);
  const w = Math.round((u1 - u0) * TILE_R), h = Math.round((v1 - v0) * TILE_R);
  const region = rectify(img, model, "along", u0, v0, w, h, TILE_R, 2);
  const webp = await encode(applyGains(region, run.kept.gains), "webp", { quality: 82 });
  return { webp, w, h, cm: [+(u1 - u0).toFixed(2), +(v1 - v0).toFixed(2)], tileAt: [+(at.u - u0).toFixed(2), +(at.v - v0).toFixed(2)] };
}

/**
 * The whole run on one photo (a path or its bytes), step after step in one go,
 * as the laptop runs it. Returns the verdict ("ready", "check" or "retake"),
 * the messages, each step's time and memory, and, unless turned down, the tile
 * (linear RGB, `tile`) and the draft record.
 */
export async function autoRun(input, { lens = true, f35 = null, length = "down", sweep = false } = {}) {
  const run = newRun({ lens, f35, length });
  const ctx = {};
  while (run.next) await runStep(run, input, ctx);
  const { opts, next, kept, ...out } = run;
  if (ctx.tile) out.tile = ctx.tile;

  if (sweep && out.draft) {
    /* the same photo with the focal length deliberately wrong: what the lens data is worth here */
    const img = ctx.img, fitArgs = fitArgsOf(run, ctx);
    out.sweep = [];
    for (const mm of [20, 24, 26, 30, 35]) {
      const fx = (mm * Math.hypot(img.w, img.h)) / 43.27;
      const r = fitCamera(img, { ...fitArgs, f: fx });
      const Sx = r.camera.cards.map((c) => c.printedAt);
      const kx = Math.max(...Sx);
      out.sweep.push({ f35: mm, tiltDeg: r.camera.tiltDeg, acrossCm: +(r.p.A / kx).toFixed(3), shiftCm: +(r.p.s / kx).toFixed(3), alongCm: +(r.p.L / kx).toFixed(3) });
    }
  }
  return out;
}

/* ------------------------------------------------------------ the pinning */

/**
 * The card's white and light grey as the site shows them, from a photo whose
 * colour was checked against the cloth: there, the tile was the cloth evened
 * to its own ground and balanced by the card, at the photo's own brightness.
 * So the squares, balanced, are what the site shows them as — carried from
 * the card's light to the cloth's average light (the cloth's ground beside the
 * card against its ground all over the photo).
 */
async function pin(file) {
  const img = await loadPhoto(file);
  const cards = withMaps(findCards(img));
  if (!cards.length) throw new Error("no card in the pinning photo");
  const onCard = (x, y) => cards.some((c) => inQuad(c.paper, x, y));
  const c = cards[0];
  const reading = readCard(img, c, onCard);
  const usable = reading.patches.filter((p) => !p.clipped && !p.dark);
  const wb = whiteBalance(usable.map((p) => p.mean));
  const cells = new Map();
  const step = Math.max(1, Math.round(c.pxPerCm / 10));
  for (let y = 0; y < img.h; y += step) for (let x = 0; x < img.w; x += step) {
    if (onCard(x, y)) continue;
    const key = `${Math.floor(x / c.pxPerCm)},${Math.floor(y / c.pxPerCm)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(pixelAt(img, x + 0.5, y + 0.5));
  }
  const all = groundOf(img, [...cells.values()]);
  const light = lumOf(all) / lumOf(reading.near);
  const out = {};
  for (const p of reading.patches) out[p.name === "white" ? "white" : "grey"] = p.clipped ? null : p.mean.map((v, i) => +(v * wb[i] * light).toFixed(4));
  return { pinned: out, patches: reading.patches.map((p) => ({ name: p.name, read: hex(p.mean), shown: hex(p.mean.map((v, i) => v * wb[i])), clipped: p.clipped })), light: +light.toFixed(4), wb: wb.map((v) => +v.toFixed(4)), near: hex(reading.near), nearShown: hex(reading.near.map((v, i) => v * wb[i])), allShown: hex(all.map((v, i) => v * wb[i])) };
}

/* ------------------------------------------------------------------ main */

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const has = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
  const ROOT = resolve(fileURLToPath(import.meta.url), "../../..");
  const where = (p) => (/^[A-Za-z]:|^\//.test(p) ? p : join(ROOT, "fabric-photos", p));
  const pinAt = opt("--pin");
  if (pinAt) {
    console.log(JSON.stringify(await pin(where(pinAt)), null, 1));
    process.exit(0);
  }
  const length = opt("--length") ?? "down", f35 = opt("--f35"), outDir = opt("--out");
  const lens = !has("--no-lens"), sweep = has("--sweep");
  const [photo] = args;
  if (!photo) {
    console.log("usage: node tools/fabric-import/auto.mjs <photo> [--length down|across] [--no-lens] [--f35 mm] [--out dir] [--sweep] | --pin <photo>");
    process.exit(1);
  }
  const t0 = performance.now();
  const r = await autoRun(where(photo), { lens, f35: f35 ? Number(f35) : null, length, sweep });
  const total = Math.round(performance.now() - t0);
  console.log(`${photo}: ${r.verdict.toUpperCase()} in ${(total / 1000).toFixed(1)} s`);
  for (const n of r.notes) console.log(`  [${n.level}] ${n.en}\n          ${n.ar}`);
  console.log(`  steps: ${r.steps.map((s) => `${s.step} ${(s.ms / 1000).toFixed(1)} s`).join(", ")}; peak ${Math.max(...r.steps.map((s) => s.peakMB))} MB`);
  if (r.photo) console.log(`  photo ${r.photo.w}×${r.photo.h}, focal length ${r.photo.focalPx} px (${r.photo.focalFrom})`);
  if (r.lattice) console.log(`  lattice: across ${r.lattice.across0}, along ${r.lattice.along0} photo px (match ${r.lattice.match.across}% / ${r.lattice.match.along}%); windows ${r.lattice.windows.across} across, ${r.lattice.windows.along} along, ${r.lattice.windows.size} px`);
  if (r.camera) console.log(`  camera: ${r.camera.tiltDeg}° off straight down, ${r.camera.heightCm} cm up, ${r.camera.pxPerCmAtCentre} px a cm; cards ${r.camera.cards.map((c) => `${c.card}: ${(c.printedAt * 100).toFixed(1)}%${c.flat ? "" : " (not flat)"}`).join(", ")}; trusted card ${r.camera.trusted}`);
  if (r.repeat?.acrossCm !== undefined) console.log(`  repeat: ${r.repeat.acrossCm} × ${r.repeat.alongCm} cm, shift ${r.repeat.shiftCm} (match ${r.repeat.match.across}% / ${r.repeat.match.along}%); the camera's own: ${r.camera.repeat.acrossCm} × ${r.camera.repeat.alongCm}, shift ${r.camera.repeat.shiftCm}`);
  if (r.draft) console.log(`  tile ${r.draft.tilePx}×${r.draft.tileHeightPx} px at ${JSON.stringify(r.draft.source.auto.tile.at)}, colour ${r.draft.color}, bands ${JSON.stringify(r.draft.source.auto.bands)}`);
  if (r.sweep) console.log(`  focal length sweep: ${r.sweep.map((s) => `${s.f35} mm → ${s.acrossCm} × ${s.alongCm}, shift ${s.shiftCm} (tilt ${s.tiltDeg}°)`).join("; ")}`);
  if (outDir && r.tile) {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "tile.webp"), r.tile.webp);
    writeFileSync(join(outDir, "preview.png"), await encode(previewOf(r.tile.coloured, r.tile.NW, r.tile.NH, r.tile.t), "png"));
  }
  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    const { tile, ...rest } = r;
    writeFileSync(join(outDir, "run.json"), JSON.stringify({ ...rest, totalMs: total }, null, 1));
  }
}
