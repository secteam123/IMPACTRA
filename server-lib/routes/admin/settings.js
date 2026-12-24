import {
  WHATSAPP_ACCESS_MODES,
  appendAuditLog,
  getEffectiveWhatsAppGroup,
  getStore,
  jsonResponse,
  normalizeWhatsAppUrl,
  parseJsonBody,
  requireAdminPermission,
  saveStore,
} from '../../_store.js';

export async function PUT(request) {
  const auth = requireAdminPermission(request, 'settings');
  if (!auth.ok) return auth.errorResponse;

  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return jsonResponse({ error: 'INVALID_BODY', message: 'Invalid JSON request body.' }, { status: 400 });
  }

  const store = getStore();
  const changes = [];

  if (parsed.data.minWithdrawalNaira !== undefined) {
    const rawMin = Number(parsed.data.minWithdrawalNaira);
    if (!Number.isFinite(rawMin) || rawMin < 1000 || rawMin > 10000000) {
      return jsonResponse(
        { error: 'INVALID_MIN_WITHDRAWAL', message: 'Minimum withdrawal must be between ₦1,000 and ₦10,000,000.' },
        { status: 400 },
      );
    }
    const minWithdrawalNaira = Math.floor(rawMin);
    store.adminConfig.minWithdrawalNaira = minWithdrawalNaira;
    changes.push(`minWithdrawalNaira=${minWithdrawalNaira}`);
  }

  if (parsed.data.whatsappAccessMode !== undefined) {
    const mode = String(parsed.data.whatsappAccessMode || '').trim().toLowerCase();
    if (!WHATSAPP_ACCESS_MODES.includes(mode)) {
      return jsonResponse(
        { error: 'INVALID_ACCESS_MODE', message: 'Choose paid_only, receipt_submitted, or all_users.' },
        { status: 400 },
      );
    }
    store.adminConfig.whatsappAccessMode = mode;
    changes.push(`whatsappAccessMode=${mode}`);
  }

  if (parsed.data.whatsappGroupUrl !== undefined) {
    const rawUrl = typeof parsed.data.whatsappGroupUrl === 'string' ? parsed.data.whatsappGroupUrl.trim() : '';
    if (!rawUrl) {
      store.adminConfig.whatsappGroupUrl = null;
      changes.push('whatsappGroupUrl=cleared');
    } else {
      const normalized = normalizeWhatsAppUrl(rawUrl);
      if (!normalized) {
        return jsonResponse(
          { error: 'INVALID_WHATSAPP_URL', message: 'Enter a valid https://chat.whatsapp.com/... or https://wa.me/... link.' },
          { status: 400 },
        );
      }
      store.adminConfig.whatsappGroupUrl = normalized;
      changes.push('whatsappGroupUrl=updated');
    }
  }

  if (changes.length === 0) {
    return jsonResponse({ error: 'NO_CHANGES', message: 'Provide a setting to update.' }, { status: 400 });
  }

  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'settings.updated',
    targetType: 'settings',
    targetId: 'platform',
    targetLabel: 'Platform Settings',
    details: changes.join(', '),
  });
  saveStore();

  const wp = getEffectiveWhatsAppGroup();
  return jsonResponse({
    ok: true,
    minWithdrawalNaira: store.adminConfig.minWithdrawalNaira,
    whatsappGroupUrl: wp.url,
    whatsappSource: wp.source,
    whatsappAccessMode: wp.accessMode,
  });
}
