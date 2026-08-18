// Lists all saved games, newest first, for the "Past rounds" screen.
// Returns lightweight summaries (not the full hole-by-hole history) so the
// list stays small even once there are many saved rounds -- the full
// record for one game is fetched separately via get-game.mjs.
import { getStore } from '@netlify/blobs';

export default async (req) => {
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Use GET' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const store = getStore('games');
  const { blobs } = await store.list();

  // Fetch each record so we can pull out just the summary fields.
  // (Netlify Blobs' list() only returns keys, not contents.)
  const records = await Promise.all(
    blobs.map(({ key }) => store.get(key, { type: 'json' }))
  );

  const summaries = records
    .filter(Boolean) // skip any key that failed to read
    .map((r) => ({
      id: r.id,
      savedAt: r.savedAt,
      displayName: r.displayName,
      course: r.course,
      totalHoles: r.totalHoles,
      players: (r.players || []).map((p) => ({ id: p.id, name: p.name, total: p.total })),
    }))
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1)); // newest first

  return new Response(JSON.stringify(summaries), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
