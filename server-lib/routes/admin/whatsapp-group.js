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
  const rawUrl = typeof parsed.data.url === 'string' ? parsed.data.url.trim() : '';
  const store = getStore();

  if (parsed.data.accessMode !== undefined) {
    const mode = String(parsed.data.accessMode || '').trim().toLowerCase();
    if (!WHATSAPP_ACCESS_MODES.includes(mode)) {
      return jsonResponse(
        { error: 'INVALID_ACCESS_MODE', message: 'Choose paid_only, receipt_submitted, or all_users.' },
        { status: 400 },
      );
    }
    store.adminConfig.whatsappAccessMode = mode;
  }

  if (!rawUrl) {
    store.adminConfig.whatsappGroupUrl = null;
    appendAuditLog({
      actorAdmin: auth.admin,
      action: 'settings.whatsapp_cleared',
      targetType: 'settings',
      targetId: 'whatsapp',
      targetLabel: 'WhatsApp Group',
      details: `Cleared WhatsApp link (accessMode=${store.adminConfig.whatsappAccessMode}).`,
    });
    saveStore();
    const wp = getEffectiveWhatsAppGroup();
    return jsonResponse({
      ok: true,
      whatsappGroupUrl: wp.url,
      whatsappSource: wp.source,
      whatsappAccessMode: wp.accessMode,
    });
  }

  const normalized = normalizeWhatsAppUrl(rawUrl);
  if (!normalized) {
    return jsonResponse(
      { error: 'INVALID_WHATSAPP_URL', message: 'Enter a valid https://chat.whatsapp.com/... or https://wa.me/... link.' },
      { status: 400 },
    );
  }

  store.adminConfig.whatsappGroupUrl = normalized;
  appendAuditLog({
    actorAdmin: auth.admin,
    action: 'settings.whatsapp_updated',
    targetType: 'settings',
    targetId: 'whatsapp',
    targetLabel: 'WhatsApp Group',
    details: `Updated WhatsApp link (accessMode=${store.adminConfig.whatsappAccessMode}).`,
  });
  saveStore();
  const wp = getEffectiveWhatsAppGroup();
  return jsonResponse({
    ok: true,
    whatsappGroupUrl: wp.url,
    whatsappSource: wp.source,
    whatsappAccessMode: wp.accessMode,
  });
}
