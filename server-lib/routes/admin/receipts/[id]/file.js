import fs from 'node:fs';
import path from 'node:path';
import {
  NO_CACHE_HEADERS,
  RECEIPTS_DIR,
  getStore,
  jsonResponse,
  requireAdminPermission,
} from '../../../../_store.js';

export async function GET(request) {
  const auth = requireAdminPermission(request, 'receipts');
  if (!auth.ok) return auth.errorResponse;

  let receiptId = '';
  try {
    const segments = new URL(request.url).pathname.split('/').filter(Boolean);
    receiptId = decodeURIComponent(segments[segments.length - 2] || '').trim();
  } catch {
    receiptId = '';
  }

  const receipt = getStore().receipts[receiptId];
  if (!receipt || !receipt.storedFileName) {
    return jsonResponse({ error: 'NOT_FOUND', message: 'Receipt file not found.' }, { status: 404 });
  }

  const resolved = path.resolve(RECEIPTS_DIR, path.basename(receipt.storedFileName));
  if (!resolved.startsWith(RECEIPTS_DIR + path.sep) || !fs.existsSync(resolved)) {
    return jsonResponse(
      { error: 'FILE_UNAVAILABLE', message: 'Receipt file is unavailable on this serverless instance.' },
      { status: 404 },
    );
  }

  const data = fs.readFileSync(resolved);
  return new Response(data, {
    status: 200,
    headers: {
      ...NO_CACHE_HEADERS,
      'Content-Type': receipt.mimeType || 'application/octet-stream',
    },
  });
}
