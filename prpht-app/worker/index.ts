/**
 * PRPHT Worker
 *
 * Runs prophecy execution (including computer-use steps) in an environment
 * with Playwright + Chromium support.
 *
 * Listens for 'prophecy/run.requested' events from Inngest and executes
 * prophecies via runProphecy.
 */

import 'dotenv/config';
import { serve } from 'inngest/node';
import { inngest } from './inngest-client';
import { prophecyRunRequested } from './functions';
import http from 'http';

const port = parseInt(process.env.PORT ?? '3000', 10);

// Verify signing key is set (for debugging)
const signingKey = process.env.INNGEST_SIGNING_KEY;
if (!signingKey) {
  console.error('[Worker] ⚠️  WARNING: INNGEST_SIGNING_KEY not set! Sync will fail.');
  console.error('[Worker] Set INNGEST_SIGNING_KEY in Railway → Variables');
} else {
  console.log('[Worker] ✅ INNGEST_SIGNING_KEY is set');
}

// Create Inngest request handler
const inngestHandler = serve({
  client: inngest,
  functions: [prophecyRunRequested],
  // Explicitly pass signing key
  ...(signingKey && { signingKey }),
});

let server: http.Server;

try {
  // Create HTTP server with routing
  server = http.createServer((req, res) => {
    // Health check endpoint
    if (req.url === '/' || req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'prpht-worker', timestamp: new Date().toISOString() }));
      return;
    }

    // Inngest endpoint
    if (req.url?.startsWith('/api/inngest')) {
      inngestHandler(req, res);
      return;
    }

    // 404 for other paths
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  server.listen(port, () => {
    console.log(`[Worker] ✅ Listening on port ${port}`);
    console.log('[Worker] ✅ Health check: GET /health');
    console.log('[Worker] ✅ Inngest endpoint: /api/inngest');
    console.log('[Worker] ✅ Ready to receive events');
  });

  // Handle errors
  server.on('error', (error: Error) => {
    console.error('[Worker] ❌ Server error:', error);
  });

  // Keep process alive
  process.on('SIGTERM', () => {
    console.log('[Worker] SIGTERM received, shutting down gracefully');
    server.close(() => {
      console.log('[Worker] Server closed');
      process.exit(0);
    });
  });

  process.on('SIGINT', () => {
    console.log('[Worker] SIGINT received, shutting down gracefully');
    server.close(() => {
      console.log('[Worker] Server closed');
      process.exit(0);
    });
  });

  // Handle uncaught errors
  process.on('uncaughtException', (error: Error) => {
    console.error('[Worker] ❌ Uncaught exception:', error);
    // Don't exit - let Railway restart it
  });

  process.on('unhandledRejection', (reason: unknown) => {
    console.error('[Worker] ❌ Unhandled rejection:', reason);
    // Don't exit - let Railway restart it
  });
} catch (error) {
  console.error('[Worker] ❌ Failed to start server:', error);
  process.exit(1);
}
