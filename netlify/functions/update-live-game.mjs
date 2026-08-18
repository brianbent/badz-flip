// Upserts one in-progress round's snapshot into the "live-games" Blobs
// store, keyed by a client-generated gameId (crypto.randomUUID(), created
// once at round start and persisted in state/localStorage). Called
// fire-and-forget from the editor's device after round start, after teams
// lock for a hole, and after each hole is accepted -- see pushLiveSnapshot()
// in index.html.
//
// No auth check: this is a device publishing its own round, same trust
// level as save-game.mjs. lastUpdated is stamped server-side (never trust
// a client-sent timestamp) so list-live-games.mjs can reliably filter out
// stale/abandoned rounds.
import { getStore } from '@netlify/blobs';

export default async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Use POST' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Body must be JSON' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!body.gameId) {
    return new Response(JSON.stringify({ error: 'Missing "gameId"' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const record = { ...body, lastUpdated: new Date().toISOString() };

  const store = getStore('live-games');
  await store.setJSON(body.gameId, record);

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
