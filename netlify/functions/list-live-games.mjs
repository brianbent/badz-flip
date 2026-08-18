// Lists in-progress rounds for the Viewer's "pick a game" screen. Returns
// lightweight summaries only (not hole history) -- the full snapshot for one
// game is fetched separately via get-live-game.mjs, same split as
// list-games.mjs/get-game.mjs for saved rounds.
//
// Rounds with no update in the last ~4 hours are excluded (abandoned/
// forgotten rounds shouldn't clutter the picker). This is a filter here,
// not a stored TTL -- stale blobs are simply left out of the response.
import { getStore } from '@netlify/blobs';

const STALE_AFTER_MS = 4 * 60 * 60 * 1000; // 4 hours

export default async (req) => {
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Use GET' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const store = getStore('live-games');
  const { blobs } = await store.list();

  const records = await Promise.all(
    blobs.map(({ key }) => store.get(key, { type: 'json' }))
  );

  const now = Date.now();
  const summaries = records
    .filter(Boolean)
    .filter((r) => now - new Date(r.lastUpdated).getTime() < STALE_AFTER_MS)
    .map((r) => ({
      gameId: r.gameId,
      gameName: r.gameName,
      course: r.course,
      totalHoles: r.totalHoles,
      currentHole: r.currentHole,
      startedAt: r.startedAt,
      lastUpdated: r.lastUpdated,
      players: (r.players || []).map((p) => ({ id: p.id, name: p.name })),
    }))
    .sort((a, b) => (a.lastUpdated < b.lastUpdated ? 1 : -1)); // most recently active first

  return new Response(JSON.stringify(summaries), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
