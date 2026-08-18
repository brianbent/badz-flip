// Removes one round's live snapshot -- called by the editor's own device
// the instant a round completes (the round is now permanently in the
// "games" store instead, via save-game.mjs), so it disappears from the
// Viewer's picker immediately rather than waiting for the 4h staleness
// filter in list-live-games.mjs.
//
// No admin token here, unlike delete-game.mjs: this isn't a destructive
// action against someone else's permanent record, just a device retracting
// its own in-progress pointer. Deleting a live-games entry that doesn't
// exist (or belongs to nobody) is harmless -- store.delete() is a no-op if
// the key is already gone.
import { getStore } from '@netlify/blobs';

export default async (req) => {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return new Response(JSON.stringify({ error: 'Use POST or DELETE' }), {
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
    return new Response(JSON.stringify({ error: 'Missing "gameId" in body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const store = getStore('live-games');
  await store.delete(body.gameId);

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
