// Deletes one saved game. This is the one function where the SERVER, not
// just the UI, must enforce who's allowed -- a non-admin poking this
// endpoint directly (e.g. from devtools) must not be able to delete games
// just because the button is hidden from them in the app.
//
// How the check works: the client sends a shared secret in the
// "x-admin-token" header. This function compares it against the
// ADMIN_TOKEN environment variable (set locally in .env, and later in the
// Netlify dashboard for production -- never hardcoded here). If it doesn't
// match, the delete is refused before touching anything.
//
// This is NOT full user-accounts security -- there's no way to know *which*
// human is deleting, just that the request came from someone who went
// through the admin login flow (Milestone 5 wires that up client-side).
// That's the same trust level as this app's existing simple login, just
// enforced server-side for the one action that can't be undone.
import { getStore } from '@netlify/blobs';

export default async (req) => {
  if (req.method !== 'DELETE') {
    return new Response(JSON.stringify({ error: 'Use DELETE' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const providedToken = req.headers.get('x-admin-token');
  const expectedToken = process.env.ADMIN_TOKEN;

  if (!expectedToken) {
    // Misconfiguration (e.g. forgot to set the env var) -- fail closed,
    // never fail open to "anyone can delete".
    return new Response(JSON.stringify({ error: 'Server is not configured for deletes' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!providedToken || providedToken !== expectedToken) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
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

  if (!body.id) {
    return new Response(JSON.stringify({ error: 'Missing "id" in body' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const store = getStore('games');
  await store.delete(body.id);

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
