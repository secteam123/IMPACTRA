import { USER_COOKIE_NAME, buildClearCookie, jsonResponse } from '../../_store.js';

export async function POST(request) {
  return jsonResponse(
    { ok: true },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildClearCookie(USER_COOKIE_NAME, request),
      },
    },
  );
}
