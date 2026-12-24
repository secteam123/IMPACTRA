import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_RECEIPT_TYPES,
  JwtSecretConfigError,
  MAX_RECEIPT_BYTES,
  RECEIPTS_DIR,
  REF_RE,
  USER_COOKIE_NAME,
  buildSetCookie,
  createMemberSessionToken,
  getAuthenticatedMember,
  getStore,
  getWhatsAppAccessForMember,
  jsonResponse,
  jwtConfigErrorResponse,
  parseJsonBody,
  requireJwtSecret,
  sanitizeDisplayFileName,
  sanitizeMember,
  saveStore,
  verifyToken,
} from '../../_store.js';

export async function POST(request) {
  try {
    requireJwtSecret();
  } catch (err) {
    if (err instanceof JwtSecretConfigError) return jwtConfigErrorResponse(err);
    throw err;
  }
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return jsonResponse(
      { ok: false, error: 'INVALID_BODY', message: 'Invalid JSON request body.' },
      { status: 400 },
    );
  }

  const body = parsed.data;
  const pendingToken = typeof body.pendingToken === 'string' ? body.pendingToken.trim() : '';
  const referenceInput = typeof body.reference === 'string' ? body.reference.trim() : '';
  const fileNameRaw = typeof body.fileName === 'string' ? body.fileName.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
  const fileBase64Raw = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';
  const senderNote =
    typeof body.senderNote === 'string'
      ? body.senderNote.replace(/[\r\n\0]/g, ' ').trim().slice(0, 120)
      : '';

  // Allow either a signed pendingToken (signup flow) OR an authenticated member session (dashboard upload!)
  let memberId = null;
  let memberRecord = null;
  let reference = referenceInput;
  const store = getStore();

  const authMember = getAuthenticatedMember(request);
  if (authMember) {
    memberId = authMember.member.id;
    memberRecord = authMember.member;
    if (!reference) {
      reference = memberRecord.paystackReference || `IMP_${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
    }
  } else if (pendingToken) {
    const pendingPayload = verifyToken('pending-payment', pendingToken);
    if (!pendingPayload || (reference && pendingPayload.ref !== reference)) {
      return jsonResponse(
        { error: 'FORBIDDEN', message: 'Could not verify ownership of this payment reference.' },
        { status: 403 },
      );
    }
    memberId = pendingPayload.memberId;
    reference = reference || pendingPayload.ref;
    memberRecord = store.members[memberId] || {
      id: pendingPayload.memberId,
      fullName: pendingPayload.fullName,
      username: pendingPayload.username,
      email: pendingPayload.email,
      phone: pendingPayload.phone,
      plan: pendingPayload.plan,
      status: 'pending',
      paystackReference: reference,
      walletBalance: 0,
      foodStreak: 0,
      lastMealAt: null,
      lastStreakAt: null,
      completedCustomJobs: {},
      mealPosts: [],
      withdrawals: [],
      activity: [],
      createdAt: new Date().toISOString(),
      activatedAt: null,
    };
  } else {
    return jsonResponse(
      { error: 'UNAUTHORIZED', message: 'Please log in or complete signup before uploading a receipt.' },
      { status: 401 },
    );
  }

  if (!REF_RE.test(reference)) {
    return jsonResponse(
      { error: 'INVALID_REFERENCE', message: 'Invalid payment reference.' },
      { status: 400 },
    );
  }

  const rule = ALLOWED_RECEIPT_TYPES[mimeType];
  if (!rule) {
    return jsonResponse(
      {
        error: 'INVALID_FILE_TYPE',
        message: 'Please upload a PNG, JPG, WEBP image or a PDF receipt.',
      },
      { status: 400 },
    );
  }

  if (!fileBase64Raw) {
    return jsonResponse(
      { error: 'EMPTY_FILE', message: 'Please choose your receipt file.' },
      { status: 400 },
    );
  }

  const cleanedBase64 = fileBase64Raw.replace(/^data:[A-Za-z0-9/+\-.]+;base64,/, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
    return jsonResponse(
      { error: 'INVALID_ENCODING', message: 'Receipt file could not be read.' },
      { status: 400 },
    );
  }

  const fileBuffer = Buffer.from(cleanedBase64, 'base64');
  if (fileBuffer.length === 0 || fileBuffer.length > MAX_RECEIPT_BYTES) {
    return jsonResponse(
      { error: 'INVALID_FILE_SIZE', message: 'Receipt file must be under 5 MB.' },
      { status: 400 },
    );
  }

  if (!rule.matchesMagic(fileBuffer)) {
    return jsonResponse(
      {
        error: 'INVALID_FILE_SIGNATURE',
        message: 'The uploaded file content does not match a valid PNG, JPG, WEBP, or PDF receipt.',
      },
      { status: 400 },
    );
  }

  const receiptId = `rcp_${crypto.randomBytes(8).toString('hex')}`;
  const storedFileName = `${receiptId}${rule.ext}`;
  const resolvedTarget = path.resolve(RECEIPTS_DIR, storedFileName);
  if (resolvedTarget.startsWith(RECEIPTS_DIR + path.sep)) {
    try {
      fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
      fs.writeFileSync(resolvedTarget, fileBuffer, { mode: 0o600 });
    } catch {
      // Best-effort tmp file write on serverless
    }
  }

  const originalName = sanitizeDisplayFileName(fileNameRaw, rule.ext);
  const uploadedAt = new Date().toISOString();
  const record = {
    id: receiptId,
    reference,
    memberId,
    originalName,
    storedFileName,
    mimeType,
    sizeBytes: fileBuffer.length,
    senderNote,
    reviewStatus: 'pending',
    adminComment: '',
    creditedAmount: null,
    adminReviewedAt: null,
    uploadedAt,
  };

  store.members[memberId] = memberRecord;
  if (memberRecord.email) store.memberIdByEmail[memberRecord.email.toLowerCase()] = memberId;
  if (memberRecord.username) store.memberIdByUsername[memberRecord.username.toLowerCase()] = memberId;
  store.receipts[receiptId] = record;
  saveStore();

  const whatsappGroup = getWhatsAppAccessForMember(memberRecord);
  const whatsappGroupUrl = whatsappGroup.unlocked ? whatsappGroup.url : null;
  const sessionToken = createMemberSessionToken(memberRecord);

  return jsonResponse(
    {
      ok: true,
      receipt: {
        id: record.id,
        reference: record.reference,
        fileName: record.originalName,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        senderNote: record.senderNote,
        uploadedAt: record.uploadedAt,
      },
      whatsappGroup,
      whatsappGroupUrl,
      whatsappGroupConfigured: whatsappGroup.configured,
      sessionToken,
      member: sanitizeMember(memberRecord),
    },
    {
      status: 200,
      headers: {
        'Set-Cookie': buildSetCookie(USER_COOKIE_NAME, sessionToken, request),
      },
    },
  );
}
