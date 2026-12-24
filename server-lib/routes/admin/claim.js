import {
  ADMIN_COOKIE_NAME,
  ADMIN_PERMISSIONS,
  JwtSecretConfigError,
  USERNAME_RE,
  buildSetCookie,
  createAdminSessionToken,
  getStore,
  hasEnvAdminConfigured,
  hashPassword,
  isAdminConfigured,
  jsonResponse,
  jwtConfigErrorResponse,
  parseJsonBody,
  requireJwtSecret,
  saveStore,
} from '../../_store.js';

export async function POST(request) {
  try {
    requireJwtSecret();
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }

  if (hasEnvAdminConfigured() || isAdminConfigured()) {
    return jsonResponse(
      { error: 'ALREADY_CONFIGURED', message: 'Admin account is already configured. Please log in.' },
      { status: 409 },
    );
  }

  const parsed = await parseJsonBody(request);
  const body = parsed.data;
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!USERNAME_RE.test(username)) {
    return jsonResponse(
      {
        error: 'INVALID_USERNAME',
        message: 'Username must be 3–32 characters (letters, numbers, dots, underscores, or hyphens).',
      },
      { status: 400 },
    );
  }
  if (password.length < 6) {
    return jsonResponse(
      { error: 'WEAK_PASSWORD', message: 'Password must be at least 6 characters.' },
      { status: 400 },
    );
  }

  const { salt, hash } = hashPassword(password);
  const store = getStore();
  store.adminConfig.adminUsername = username;
  store.adminConfig.adminPasswordSalt = salt;
  store.adminConfig.adminPasswordHash = hash;
  saveStore();

  const superAdmin = {
    id: 'super_admin',
    username,
    email: null,
    label: 'Super Admin',
    role: 'super_admin',
    permissions: [...ADMIN_PERMISSIONS],
    isActive: true,
    tokenVersion: 1,
  };
  const token = createAdminSessionToken(superAdmin);
  return jsonResponse(
    { ok: true, role: 'admin', admin: superAdmin, token },
    {
      status: 201,
      headers: {
        'Set-Cookie': buildSetCookie(ADMIN_COOKIE_NAME, token, request),
      },
    },
  );
}
