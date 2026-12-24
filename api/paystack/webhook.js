import crypto from 'node:crypto';
import { getPaystackSecretKey } from '../_lib.js';

export async function POST(request) {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return new Response('Not configured', { status: 500 });
  }

  const signature = (request.headers.get('x-paystack-signature') || '').trim();
  const rawBody = await request.text();
  if (!signature || !rawBody) {
    return new Response('Missing signature', { status: 401 });
  }

  const expectedHex = crypto.createHmac('sha512', secretKey).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return new Response('Invalid signature', { status: 401 });
  }

  try {
    JSON.parse(rawBody);
  } catch {
    return new Response('Invalid payload', { status: 400 });
  }

  return new Response('OK', { status: 200 });
}
