/* ============================================================================
   pace.js — how a nightly run spreads its work
   ----------------------------------------------------------------------------
   Kept apart from build.js so the tests can check it without starting a run.
   ========================================================================== */

/* Small, stable string hash. Also decides which detail shard a listing lands
   in, so changing it would move every listing to a new shard. */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/* `size` workers take items in order until the list or the time runs out.
   Returns how many items were never started. */
export async function pool(items, size, worker, { until = Infinity } = {}) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length && Date.now() < until) { const idx = i++; await worker(items[idx], idx); }
  }));
  return items.length - i;
}

/* Boards with roles on the live board first, so a lane that runs out of time
   leaves behind boards that had nothing. The rest are shuffled differently
   every night (but repeatably within a night), so a board that keeps landing
   at the back of a slow lane still gets checked on other nights. */
export function laneOrder(boards, live, night) {
  const first = [], rest = [];
  for (const c of boards) (live.has(`${c.ats}:${c.token}`) ? first : rest).push(c);
  const key = (c) => fnv1a(`${night}:${c.ats}:${c.token}`);
  rest.sort((a, b) => key(a) - key(b));
  return first.concat(rest);
}

/* "ats:token" for every board that has at least one role on a board file. */
export function liveKeys(index) {
  return new Set((index?.jobs || []).map((j) => String(j.id).split(":").slice(0, 2).join(":")));
}
