/**
 * E2E: Async execute API + polling
 *
 * Verifies that:
 * 1. POST /api/prophecies/[id]/execute returns { runId, status: 'pending' } immediately.
 * 2. GET /api/runs/[runId] eventually returns a terminal status (success | failed).
 *
 * Usage:
 *   APP_URL=http://localhost:3000 PROPHECY_ID=... AUTH_COOKIE="next-auth.session-token=..." tsx scripts/e2e-async-execute.ts
 *
 * Get AUTH_COOKIE by logging in via the app, then copying the session cookie from devtools.
 * Alternatively, run the app + worker, trigger execute from the UI, and poll GET /api/runs/[runId] manually.
 */

import 'dotenv/config';

const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const PROPHECY_ID = process.env.PROPHECY_ID;
const AUTH_COOKIE = process.env.AUTH_COOKIE;
const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 120_000;

async function main() {
  if (!PROPHECY_ID) {
    console.error('Missing PROPHECY_ID. Set it in env.');
    process.exit(1);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (AUTH_COOKIE) {
    headers['Cookie'] = AUTH_COOKIE;
  }

  console.log('1. POST /api/prophecies/[id]/execute ...');
  const execRes = await fetch(`${APP_URL}/api/prophecies/${PROPHECY_ID}/execute`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ isTestRun: true }),
  });

  if (!execRes.ok) {
    console.error('Execute failed:', execRes.status, await execRes.text());
    process.exit(1);
  }

  const execJson = (await execRes.json()) as { runId?: string; status?: string; error?: string };
  if (!execJson.runId || execJson.status !== 'pending') {
    console.error('Expected { runId, status: "pending" }. Got:', execJson);
    process.exit(1);
  }

  console.log('   runId:', execJson.runId, 'status:', execJson.status);

  const runId = execJson.runId;
  const deadline = Date.now() + POLL_TIMEOUT_MS;

  console.log('2. Polling GET /api/runs/[runId] ...');
  while (Date.now() < deadline) {
    const runRes = await fetch(`${APP_URL}/api/runs/${runId}`, { headers });
    if (!runRes.ok) {
      console.error('Run fetch failed:', runRes.status);
      await sleep(POLL_INTERVAL_MS);
      continue;
    }

    const runJson = (await runRes.json()) as { status?: string; error?: string };
    const status = runJson.status;

    if (status === 'success' || status === 'failed') {
      console.log('   Terminal status:', status);
      if (runJson.error) console.log('   Error:', runJson.error);
      process.exit(status === 'success' ? 0 : 1);
    }

    process.stdout.write('.');
    await sleep(POLL_INTERVAL_MS);
  }

  console.error('\nPoll timeout. Run may still be pending (worker not running?).');
  process.exit(1);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

main();
