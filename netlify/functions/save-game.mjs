// Saves one finished round ("game") to the "games" Blobs store, keyed by a
// generated id. This is the write side of saved-game persistence -- the
// read side (list-games.mjs, get-game.mjs) comes in Milestone 3.
//
// A "saved game" record looks like:
//   {
//     id,            // generated here, e.g. "20260818-a1b2c3d4"
//     savedAt,       // generated here, ISO timestamp
//     displayName,   // optional human label; auto-generated if not given
//     course,        // "dye" | "fazio" | "away"
//     totalHoles,
//     baseBet,
//     players,       // [{ id, name, total, parDelta }, ...] -- final totals
//     holeHistory,   // the same hole-by-hole array the app already tracks
//     settlements,   // [{ from, to, amount }, ...] -- who owes whom
//   }
// This is deliberately just "today's end-of-round state, trimmed to what
// the app's own end screen already shows" -- no new concepts.
import { getStore } from '@netlify/blobs';
import { randomUUID } from 'node:crypto';

function makeId() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, ''); // 20260818
  const randPart = randomUUID().split('-')[0]; // 8 random hex chars
  return `${datePart}-${randPart}`;
}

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

  if (!Array.isArray(body.players) || body.players.length === 0) {
    return new Response(JSON.stringify({ error: '"players" must be a non-empty array' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const id = makeId();
  const savedAt = new Date().toISOString();
  const record = {
    id,
    savedAt,
    displayName: body.displayName || `Round — ${savedAt.slice(0, 10)}`,
    course: body.course || 'dye',
    totalHoles: body.totalHoles || 18,
    baseBet: body.baseBet || 5,
    players: body.players,
    holeHistory: Array.isArray(body.holeHistory) ? body.holeHistory : [],
    settlements: Array.isArray(body.settlements) ? body.settlements : [],
  };

  const store = getStore('games');
  await store.setJSON(id, record);

  return new Response(JSON.stringify({ id }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
