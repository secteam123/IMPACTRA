import {
  ADMIN_COOKIE_NAME,
  JwtSecretConfigError,
  USER_COOKIE_NAME,
  buildSetCookie,
  createAdminSessionToken,
  createMemberSessionToken,
  getStore,
  isAdminConfigured,
  jsonResponse,
  jwtConfigErrorResponse,
  parseJsonBody,
  sanitizeMember,
  verifyAdminLogin,
  verifyPassword,
} from '../_store.js';

export async function POST(request) {
  const parsed = await parseJsonBody(request);
  const body = parsed.data;
  const identifierRaw =
    typeof body.identifier === 'string'
      ? body.identifier
      : typeof body.email === 'string'
        ? body.email
        : typeof body.username === 'string'
          ? body.username
          : typeof body.phone === 'string'
            ? body.phone
            : '';
  const identifier = identifierRaw.trim();
  const normId = identifier.toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!identifier || !password) {
    return jsonResponse(
      { error: 'INVALID_CREDENTIALS', message: 'Enter your username, email, or phone and password.' },
      { status: 400 },
    );
  }

  // Unified Super Admin & Sub-Admin check (supports username, email, or phone)
  if (isAdminConfigured()) {
    const adminResult = verifyAdminLogin(identifier, password);
    if (adminResult.ok) {
      try {
        const adminToken = createAdminSessionToken(adminResult.admin);
        return jsonResponse(
          { role: 'admin', admin: adminResult.admin, token: adminToken },
          {
            status: 200,
            headers: {
              'Set-Cookie': buildSetCookie(ADMIN_COOKIE_NAME, adminToken, request),
            },
          },
        );
      } catch (err) {
        if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
        throw err;
      }
    }
    if (adminResult.reason === 'suspended') {
      return jsonResponse(
        { error: 'ADMIN_SUSPENDED', message: 'This admin account has been suspended. Contact the Super Admin.' },
        { status: 403 },
      );
    }
  }

  const store = getStore();
  const memberId = store.memberIdByEmail[normId] || store.memberIdByUsername[normId];
  const member = memberId ? store.members[memberId] : undefined;

  if (!member || !member.passwordSalt || !member.passwordHash) {
    return jsonResponse(
      { error: 'INVALID_CREDENTIALS', message: 'Incorrect username, email, phone, or password.' },
      { status: 401 },
    );
  }

  if (member.isActive === false) {
    return jsonResponse(
      { error: 'ACCOUNT_SUSPENDED', message: 'Your account has been suspended. Please contact support.' },
      { status: 403 },
    );
  }

  if (!verifyPassword(password, member.passwordSalt, member.passwordHash)) {
    return jsonResponse(
      { error: 'INVALID_CREDENTIALS', message: 'Incorrect username, email, phone, or password.' },
      { status: 401 },
    );
  }

  try {
    const token = createMemberSessionToken(member);
    return jsonResponse(
      { role: 'member', token, member: sanitizeMember(member) },
      {
        status: 200,
        headers: {
          'Set-Cookie': buildSetCookie(USER_COOKIE_NAME, token, request),
        },
      },
    );
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }
}
