import { NO_CACHE_HEADERS } from '../_store.js';

export async function GET() {
  const payload = `data: ${JSON.stringify({ type: 'ready' })}\n\n`;
  return new Response(payload, {
    status: 200,
    headers: {
      ...NO_CACHE_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, no-transform',
      Connection: 'keep-alive',
    },
  });
}
