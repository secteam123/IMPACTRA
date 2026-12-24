import {
  PLANS,
  getAllPlans,
  getMinWithdrawalNaira,
  getPaystackMode,
  getPaystackSecretKey,
  getSafeWhatsAppGroupUrl,
  getWhatsAppAccessMode,
  isJwtSecretConfigured,
  isPersistentDatabaseConfigured,
  jsonResponse,
} from '../../_store.js';

export async function GET() {
  return jsonResponse({
    paystackConfigured: Boolean(getPaystackSecretKey()),
    paystackMode: getPaystackMode(),
    jwtSecretConfigured: isJwtSecretConfigured(),
    whatsappGroupConfigured: Boolean(getSafeWhatsAppGroupUrl()),
    whatsappAccessMode: getWhatsAppAccessMode(),
    minWithdrawalNaira: getMinWithdrawalNaira(),
    persistentDatabaseConfigured: isPersistentDatabaseConfigured(),
    plans: PLANS,
    allPlans: getAllPlans(),
  });
}
