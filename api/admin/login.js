import {
  ADMIN_COOKIE_NAME,
  JwtSecretConfigError,
  buildSetCookie,
  createAdminSessionToken,
  isAdminConfigured,
  jsonResponse,
  jwtConfigErrorResponse,
  parseJsonBody,
  requireJwtSecret,
  verifyAdminLogin,
} from '../_store.js';

export async function POST(request) {
  try {
    requireJwtSecret();
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }

  if (!isAdminConfigured()) {
    return jsonResponse(
      {
        error: 'ADMIN_NOT_CONFIGURED',
        message: 'Admin credentials are not configured yet. Set ADMIN_EMAIL/ADMIN_USERNAME and ADMIN_PASSWORD/ADMIN_PASSCODE in Vercel, or use first-run setup.',
      },
      { status: 503 },
    );
  }

  const parsed = await parseJsonBody(request);
  const body = parsed.data;
  const identifier = String(body.identifier ?? body.email ?? body.username ?? body.phone ?? '').trim();
  const password = typeof body.password === 'string' ? body.password : '';

  const result = verifyAdminLogin(identifier, password);
  if (!result.ok) {
    if (result.reason === 'suspended') {
      return jsonResponse(
        { error: 'ADMIN_SUSPENDED', message: 'This admin account has been suspended. Contact the Super Admin.' },
        { status: 403 },
      );
    }
    return jsonResponse(
      { error: 'INVALID_CREDENTIALS', message: 'Incorrect admin username, email, phone, or password.' },
      { status: 401 },
    );
  }

  const token = createAdminSessionToken(result.admin);
  return jsonResponse(
    { ok: true, role: 'admin', admin: result.admin, token },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildSetCookie(ADMIN_COOKIE_NAME, token, request),
      },
    },
  );
}
