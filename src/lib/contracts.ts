// The agreement wording, versions and text builders live in files that the website and the
// `contracts` Edge Function both import, so the two can never drift apart. Edit the wording
// there (supabase/functions/_shared/interventionAgreement.ts and
// readinessIntensiveAgreement.ts), not here.
export {
  buildInterventionAgreementText,
  CLIENT_TERMS_MARKER,
  formatUsdFromCents,
  interventionFeeClause,
  INTERVENTION_CONTRACT_VERSION,
  MAX_CASE_NOTES_LENGTH,
} from "../../supabase/functions/_shared/interventionAgreement";
export type { InterventionAgreementFields } from "../../supabase/functions/_shared/interventionAgreement";
export {
  buildReadinessIntensiveAgreementText,
  READINESS_INTENSIVE_AGREEMENT_VERSION,
} from "../../supabase/functions/_shared/readinessIntensiveAgreement";

export const STANDARD_INTERVENTION_FEE_CENTS = 950000;
export const STANDARD_INTERVENTION_FEE_DOLLARS = STANDARD_INTERVENTION_FEE_CENTS / 100;

export const INTERVENTION_DISCOUNT_CODES: Record<string, number> = {
  SAVE500: 50000,
  SAVE1000: 100000,
  SAVE1500: 150000,
  SAVE2000: 200000,
  SAVE2500: 250000,
};

export function normalizeDiscountCode(code: string) {
  return code.trim().toUpperCase();
}

export function resolveDiscountCents(code: string) {
  const normalized = normalizeDiscountCode(code);
  return INTERVENTION_DISCOUNT_CODES[normalized] ?? 0;
}
