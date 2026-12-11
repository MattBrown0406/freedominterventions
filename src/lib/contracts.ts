// The agreement wording, version and text builder live in one file that the website and the
// `contracts` Edge Function both import, so the two can never drift apart. Edit the wording
// there (supabase/functions/_shared/interventionAgreement.ts), not here.
export {
  buildInterventionAgreementText,
  CLIENT_TERMS_MARKER,
  formatUsdFromCents,
  INTERVENTION_CONTRACT_TEXT,
  INTERVENTION_CONTRACT_VERSION,
  MAX_CASE_NOTES_LENGTH,
} from "../../supabase/functions/_shared/interventionAgreement";
export type { InterventionAgreementFields } from "../../supabase/functions/_shared/interventionAgreement";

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
