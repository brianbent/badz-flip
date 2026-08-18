// Fetches one saved game in full (including hole-by-hole history) for a
// detail/scorecard view. Used after a user taps a row in the "Past rounds"
// list produced by list-games.mjs.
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

  const store = getStore('games');
  const record = await store.get(id, { type: 'json' });

  if (!record) {
    return new Response(JSON.stringify({ error: `No saved game with id "${id}"` }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify(record), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
