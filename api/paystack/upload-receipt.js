import crypto from 'node:crypto';
import {
  ALLOWED_RECEIPT_TYPES,
  MAX_RECEIPT_BYTES,
  REF_RE,
  buildMemberProfile,
  getPaystackSecretKey,
  getSafeWhatsAppGroupUrl,
  parseJsonBody,
  sanitizeDisplayFileName,
  verifyPendingToken,
} from '../_lib.js';

export async function POST(request) {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    return Response.json(
      {
        ok: false,
        error: 'PAYSTACK_NOT_CONFIGURED',
        message: 'Server payment configuration is missing.',
      },
      { status: 500 },
    );
  }

  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return Response.json(
      { ok: false, error: 'INVALID_BODY', message: 'Invalid JSON request body.' },
      { status: 400 },
    );
  }

  const body = parsed.data;
  const pendingToken = typeof body.pendingToken === 'string' ? body.pendingToken.trim() : '';
  const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
  const fileNameRaw = typeof body.fileName === 'string' ? body.fileName.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
  const fileBase64Raw = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
  const senderNote =
    typeof body.senderNote === 'string'
      ? body.senderNote.replace(/[\r\n\0]/g, ' ').trim().slice(0, 120)
      : '';

  if (!pendingToken) {
    return Response.json(
      { error: 'UNAUTHORIZED', message: 'Payment session expired. Please register again.' },
      { status: 401 },
    );
  }

  if (!REF_RE.test(reference)) {
    return Response.json(
      { error: 'INVALID_REFERENCE', message: 'Invalid payment reference.' },
      { status: 400 },
    );
  }

  const session = verifyPendingToken(pendingToken, secretKey);
  if (!session || session.ref !== reference) {
    return Response.json(
      {
        error: 'FORBIDDEN',
        message: 'Could not verify ownership of this payment reference.',
      },
      { status: 403 },
    );
  }

  const rule = ALLOWED_RECEIPT_TYPES[mimeType];
  if (!rule) {
    return Response.json(
      {
        error: 'INVALID_FILE_TYPE',
        message: 'Please upload a PNG, JPG, WEBP image or a PDF receipt.',
      },
      { status: 400 },
    );
  }

  if (!fileBase64Raw) {
    return Response.json(
      { error: 'EMPTY_FILE', message: 'Please choose your receipt file.' },
      { status: 400 },
    );
  }

  const cleanedBase64 = fileBase64Raw.replace(/^data:[A-Za-z0-9/+\-.]+;base64,/, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
    return Response.json(
      { error: 'INVALID_ENCODING', message: 'Receipt file could not be read.' },
      { status: 400 },
    );
  }

  const fileBuffer = Buffer.from(cleanedBase64, 'base64');
  if (fileBuffer.length === 0 || fileBuffer.length > MAX_RECEIPT_BYTES) {
    return Response.json(
      { error: 'INVALID_FILE_SIZE', message: 'Receipt file must be under 5 MB.' },
      { status: 400 },
    );
  }

  if (!rule.matchesMagic(fileBuffer)) {
    return Response.json(
      {
        error: 'INVALID_FILE_SIGNATURE',
        message: 'The uploaded file content does not match a valid PNG, JPG, WEBP, or PDF receipt.',
      },
      { status: 400 },
    );
  }

  const receiptId = `rcp_${crypto.randomBytes(8).toString('hex')}`;
  const originalName = sanitizeDisplayFileName(fileNameRaw, rule.ext);
  const uploadedAt = new Date().toISOString();
  const whatsappGroupUrl = getSafeWhatsAppGroupUrl();
  const sessionToken = crypto.randomBytes(32).toString('hex');
  const member = buildMemberProfile({
    id: session.memberId,
    fullName: session.fullName,
    username: session.username,
    email: session.email,
    phone: session.phone,
    plan: session.plan,
    status: 'pending',
  });

  return Response.json(
    {
      ok: true,
      receipt: {
        id: receiptId,
        reference,
        fileName: originalName,
        mimeType,
        sizeBytes: fileBuffer.length,
        senderNote,
        uploadedAt,
      },
      whatsappGroupUrl,
      whatsappGroupConfigured: Boolean(whatsappGroupUrl),
      sessionToken,
      member,
    },
    { status: 200 },
  );
}
