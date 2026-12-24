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
} from '../../_store.js';

export async function POST(request) {
  try {
    requireJwtSecret();

    if (!isAdminConfigured()) {
      return jsonResponse(
        {
          ok: false,
          error: 'ADMIN_NOT_CONFIGURED',
          message:
            'Admin credentials are not configured yet. Set ADMIN_EMAIL/ADMIN_USERNAME and ADMIN_PASSWORD/ADMIN_PASSCODE in Vercel, or use first-run setup.',
        },
        { status: 503 },
      );
    }

    const parsed = await parseJsonBody(request);
    if (!parsed.ok) {
      return jsonResponse(
        { ok: false, error: 'INVALID_BODY', message: 'Invalid JSON request body.' },
        { status: 400 },
      );
    }

    const body = parsed.data;
    const identifier = String(body.identifier ?? body.email ?? body.username ?? body.phone ?? '').trim();
    const password = typeof body.password === 'string' ? body.password : '';

    if (!identifier || !password) {
      return jsonResponse(
        {
          ok: false,
          error: 'INVALID_CREDENTIALS',
          message: 'Enter your admin username, email, or phone and password.',
        },
        { status: 400 },
      );
    }

    const result = verifyAdminLogin(identifier, password);
    if (!result.ok) {
      if (result.reason === 'suspended') {
        return jsonResponse(
          {
            ok: false,
            error: 'ADMIN_SUSPENDED',
            message: 'This admin account has been suspended. Contact the Super Admin.',
          },
          { status: 403 },
        );
      }
      return jsonResponse(
        {
          ok: false,
          error: 'INVALID_CREDENTIALS',
          message: 'Incorrect admin username, email, phone, or password.',
        },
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
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    console.error('[api/admin/login] Unexpected error:', err instanceof Error ? err.message : String(err));
    return jsonResponse(
      {
        ok: false,
        error: 'SERVER_ERROR',
        message: 'A server error occurred while logging in. Check Vercel Function Logs and environment variables.',
      },
      { status: 500 },
    );
  }
}
