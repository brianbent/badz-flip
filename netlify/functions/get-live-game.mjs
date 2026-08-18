// Fetches one in-progress round's full live snapshot -- used both for the
// initial load when a viewer picks a game and for the ~10s poll while
// they're watching it. Pattern mirrors get-game.mjs.
import { getStore } from '@netlify/blobs';

export default async (req) => {
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Use GET' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return new Response(JSON.stringify({ error: 'Missing "id" query parameter' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const store = getStore('live-games');
  const record = await store.get(id, { type: 'json' });

  if (!record) {
    return new Response(JSON.stringify({ error: `No live game with id "${id}"` }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify(record), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
