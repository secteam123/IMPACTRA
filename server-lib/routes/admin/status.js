import {
  authenticateAdmin,
  hasEnvAdminConfigured,
  isAdminConfigured,
  isJwtSecretConfigured,
  jsonResponse,
} from '../../_store.js';

export async function GET(request) {
  const configured = isAdminConfigured();
  const envOverride = hasEnvAdminConfigured();
  const jwtSecretConfigured = isJwtSecretConfigured();

  if (!jwtSecretConfigured) {
    return jsonResponse(
      {
        configured,
        envOverride,
        jwtSecretConfigured: false,
        authenticated: false,
        admin: null,
        error: 'JWT_SECRET_MISSING_OR_WEAK',
        message: 'Server misconfigured: JWT_SECRET is missing or shorter than 32 characters.',
      },
      { status: 500 },
    );
  }

  const auth = authenticateAdmin(request);
  return jsonResponse({
    configured,
    envOverride,
    jwtSecretConfigured: true,
    authenticated: auth.ok,
    admin: auth.ok ? auth.admin : null,
  });
}
