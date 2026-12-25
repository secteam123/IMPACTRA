import {
  PLANS,
  getAllPlans,
  getMinWithdrawalNaira,
  getMovantraMode,
  getMovantraPublicKey,
  getMovantraSecretKey,
  getSafeWhatsAppGroupUrl,
  getWhatsAppAccessMode,
  isJwtSecretConfigured,
  isPersistentDatabaseConfigured,
  jsonResponse,
} from '../../_store.js';

export async function GET() {
  return jsonResponse({
    movantraConfigured: Boolean(getMovantraSecretKey()),
    movantraMode: getMovantraMode(),
    movantraPublicKey: getMovantraPublicKey() || null,
    jwtSecretConfigured: isJwtSecretConfigured(),
    whatsappGroupConfigured: Boolean(getSafeWhatsAppGroupUrl()),
    whatsappAccessMode: getWhatsAppAccessMode(),
    minWithdrawalNaira: getMinWithdrawalNaira(),
    persistentDatabaseConfigured: isPersistentDatabaseConfigured(),
    plans: PLANS,
    allPlans: getAllPlans(),
  });
}
