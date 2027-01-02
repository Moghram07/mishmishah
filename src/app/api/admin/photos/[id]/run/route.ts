import { json, requireAdmin } from "@/lib/admin/server/session";
import { PHOTO_ID } from "@/lib/admin/server/photos";
import { readRun, setLength, setNudge, setTaps, stepRun, type RunResult } from "@/lib/admin/server/runs";

export const dynamic = "force-dynamic";
/* one step a call: the longest takes about 40 s on the laptop; a function may run 300 s on Vercel's Hobby plan */
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

const answer = (r: RunResult) => json(r.view ? { run: r.view, ...(r.error ? { error: r.error } : {}) } : { error: r.error }, r.status ?? 200);

/** A photo's run: its progress, what it said, the review's numbers. Signed-in admin only. */
export async function GET(request: Request, { params }: Ctx) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const { id } = await params;
  if (!PHOTO_ID.test(id)) return json({ error: "no such photo" }, 404);
  return answer(await readRun(id));
}

/**
 * `{ action: "step" }` runs the next stage of steps; `{ action: "taps", taps }`
 * gives the card's four corners tapped on the photo; `{ action: "length", length }` says
 * which way the cloth's length runs ("down" or "across"); `{ action: "nudge",
 * nudge }` keeps the colour nudge. Signed-in admin only, from the site's own pages.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { refused } = await requireAdmin(request);
  if (refused) return refused;
  const { id } = await params;
  if (!PHOTO_ID.test(id)) return json({ error: "no such photo" }, 404);
  const body = (await request.json().catch(() => ({}))) as { action?: unknown; length?: unknown; nudge?: unknown; taps?: unknown };
  if (body.action === "step") return answer(await stepRun(id));
  if (body.action === "taps") return answer(await setTaps(id, body.taps));
  if (body.action === "length") return answer(await setLength(id, body.length));
  if (body.action === "nudge") return answer(await setNudge(id, body.nudge));
  return json({ error: "unknown action" }, 400);
}
