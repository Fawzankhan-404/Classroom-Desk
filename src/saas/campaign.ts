import { Plan } from "./types.js";

export const TRIAL_PRICE_PAISE = 900;
export const TRIAL_DURATION_MS = 168 * 60 * 60 * 1000;
export const CAMPAIGN_TIME_ZONE = "Asia/Kolkata";
export const CAMPAIGN_END_ISO = "2026-10-20T18:29:59.999Z";
export const PROMOTION_END_ISO = "2027-01-01T00:00:00+05:30";
export const PROMOTION_END_UTC = "2026-12-31T18:30:00.000Z";
export const PROMOTION_END_MS = Date.parse(PROMOTION_END_UTC);

/** The exam-season promotion is available strictly before midnight IST. */
export function isPromotionOpen(now: Date): boolean {
  return Number.isFinite(now.getTime()) && now.getTime() < PROMOTION_END_MS;
}

export function isTrialPurchaseOpen(now: Date): boolean {
  return now.getTime() <= new Date(CAMPAIGN_END_ISO).getTime();
}

/** Provider order timestamps are authoritative for campaign eligibility. */
export function isTrialOrderCreatedByCutoff(createdAt: unknown): createdAt is number {
  if (typeof createdAt !== "number" || !Number.isSafeInteger(createdAt) || createdAt <= 0) return false;
  const createdAtMs = createdAt * 1000;
  return Number.isSafeInteger(createdAtMs) && createdAtMs <= Date.parse(CAMPAIGN_END_ISO);
}

export function trialExpiry(paidAt: Date): Date {
  return new Date(paidAt.getTime() + TRIAL_DURATION_MS);
}

export function planPricePaise(plan: Plan): number {
  return plan === "student" ? 9900 : 19900;
}
