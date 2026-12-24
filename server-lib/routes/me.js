import {
  JwtSecretConfigError,
  getAuthenticatedMember,
  getWhatsAppAccessForMember,
  jsonResponse,
  jwtConfigErrorResponse,
  sanitizeMember,
} from '../_store.js';

export async function GET(request) {
  let auth = null;
  try {
    auth = getAuthenticatedMember(request);
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }

  if (!auth) {
    return jsonResponse(
      { error: 'UNAUTHORIZED', message: 'Please log in.' },
      { status: 401 },
    );
  }

  const member = sanitizeMember(auth.member);
  const whatsappGroup = getWhatsAppAccessForMember(auth.member);
  return jsonResponse({ member, whatsappGroup });
}
