// Throwaway smoke-test function. Confirms Netlify Functions + Netlify Blobs
// both work in this environment before any real game data is involved.
// Safe to delete once Milestone 2 (save-game) is working.
//
// Written in the modern "V2" Netlify Functions format (a default-exported
// async function taking the standard web Request, returning a Response) --
// V2 is what gets Netlify Blobs' site/token context auto-injected, both
// locally via `netlify dev` and in production. The older `exports.handler`
// style does NOT get this auto-injection, which is why an earlier version
// of this file failed with MissingBlobsEnvironmentError.
import { getStore } from '@netlify/blobs';

export default async () => {
  const store = getStore('debug');
  const value = { hello: 'world', ts: Date.now() };

  await store.setJSON('ping', value);
  const readBack = await store.get('ping', { type: 'json' });

  return new Response(JSON.stringify({ wrote: value, readBack }), {
    headers: { 'Content-Type': 'application/json' },
  });
};
