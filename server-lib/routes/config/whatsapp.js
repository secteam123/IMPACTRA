import {
  JwtSecretConfigError,
  getAuthenticatedMember,
  getWhatsAppAccessForMember,
  jsonResponse,
  jwtConfigErrorResponse,
} from '../../_store.js';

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
      { error: 'UNAUTHORIZED', message: 'Please log in to check WhatsApp group access.' },
      { status: 401 },
    );
  }

  const access = getWhatsAppAccessForMember(auth.member);
  return jsonResponse({ ok: true, whatsappGroup: access });
}
