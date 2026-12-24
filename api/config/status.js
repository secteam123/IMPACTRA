import {
  DEFAULT_MIN_WITHDRAWAL_NAIRA,
  PLANS,
  getPaystackMode,
  getPaystackSecretKey,
  getSafeWhatsAppGroupUrl,
} from '../_lib.js';

export async function GET() {
  const secretKey = getPaystackSecretKey();

  return Response.json(
    {
      paystackConfigured: Boolean(secretKey),
      paystackMode: getPaystackMode(secretKey),
      whatsappGroupConfigured: Boolean(getSafeWhatsAppGroupUrl()),
      minWithdrawalNaira: DEFAULT_MIN_WITHDRAWAL_NAIRA,
      plans: PLANS,
      allPlans: [
        { ...PLANS.magnate, isDefault: true },
        { ...PLANS.tycoon, isDefault: true },
      ],
    },
    { status: 200 },
  );
}
