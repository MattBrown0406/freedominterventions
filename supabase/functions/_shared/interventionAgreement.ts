// Single source of truth for the Intervention Services Agreement.
//
// This file is imported by BOTH the website (via src/lib/contracts.ts) and the `contracts`
// Edge Function. The server rebuilds/verifies every signed agreement against this exact text,
// so the wording a family reviews on the page is the wording that gets stored and put in the
// signed PDF. Keep this file free of imports and of browser/Deno-only APIs so both sides can
// load it. If the legal wording changes, bump INTERVENTION_CONTRACT_VERSION.
//
// The fee each family was quoted is written into the "Fees and Payment" clause itself, so the
// body is built per family (buildInterventionContractBody) rather than being one fixed text.

export const INTERVENTION_CONTRACT_VERSION = "2026.12.11";

// The wording used before the fee was written into the clause ("The standard intervention fee
// is $9,500.00"). A page published before this change still sends it, and what a family read
// is what must be stored, so the server keeps accepting it under its own version.
export const LEGACY_INTERVENTION_CONTRACT_VERSION = "2026.04.25";

export type AgreementAmounts = {
  baseAmountCents: number;
  discountCents: number;
  finalAmountCents: number;
};

/** "$9,500" for whole-dollar amounts, "$4,999.50" when there are cents (never rounds). */
export function formatUsdFromCents(cents: number): string {
  const whole = Number.isInteger(cents) && cents % 100 === 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(cents / 100);
}

/** "$9,500.00": how amounts are written inside the agreement's clauses. */
export function formatUsdWithCents(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

/** The sentence in "Fees and Payment" that states this family's fee. */
export function interventionFeeClause(amounts: AgreementAmounts): string {
  const fee = formatUsdWithCents(amounts.finalAmountCents);
  if (amounts.discountCents > 0) {
    return `The fee for the intervention services is ${formatUsdWithCents(amounts.baseAmountCents)}. A discount of ${formatUsdWithCents(amounts.discountCents)} has been applied, so the total fee due under this Agreement is ${fee} (the "Intervention Fee").`;
  }
  return `The fee for the intervention services under this Agreement is ${fee} (the "Intervention Fee").`;
}

const CHECKOUT_CLAUSE = "The Intervention Fee is the amount presented to Client for payment at checkout when this Agreement is signed.";

const LEGACY_FEE_CLAUSES: [string, string] = [
  "The standard intervention fee is $9,500.00.",
  "If a valid discount code is applied and accepted by Interventionist's system, the discount amount reduces the fee shown in this Agreement and at checkout.",
];

const contractBody = (version: string, feeClauses: [string, string]) => `INTERVENTION SERVICES AGREEMENT

Version: ${version}

Parties
This Intervention Services Agreement (the "Agreement") is entered into between Freedom Interventions ("Interventionist") and the financially responsible party who signs this Agreement ("Client"). The person for whom intervention-related services are being sought is referred to as the "Participant." The Participant is not a signatory unless separately identified as Client.

Purpose
Client is engaging Interventionist to provide professional intervention-related consulting and support services for the Participant. Client understands that intervention services are intended to improve the family's readiness, communication, planning, and treatment coordination, but do not guarantee any specific outcome, including treatment admission, sobriety, relapse prevention, or treatment completion.

Services
Unless otherwise agreed in writing, services may include:
1. Pre-intervention consultation, planning, rehearsal, and family preparation;
2. Recommendations regarding treatment options and logistical next steps;
3. Coordination related to intervention execution;
4. Conducting the intervention itself, if appropriate;
5. Transport coordination or accompaniment if separately agreed;
6. Limited post-intervention follow-up and family guidance.

No Medical or Legal Services
Interventionist is not providing medical care, psychiatric treatment, psychotherapy, legal advice, emergency response services, or a guarantee of treatment placement. Client agrees to seek emergency services by calling 911 or the appropriate crisis/emergency provider if an urgent medical, psychiatric, or safety emergency exists.

Client Responsibilities
Client agrees to:
1. Provide accurate information to the best of Client's knowledge;
2. Act in good faith and cooperate with planning instructions;
3. Avoid undermining, sabotaging, or prematurely disclosing the intervention plan when instructed not to do so;
4. Understand that Participant retains free will and may refuse treatment or recommendations;
5. Remain financially responsible for all fees and approved expenses under this Agreement.

Fees and Payment
1. ${feeClauses[0]}
2. ${feeClauses[1]}
3. The intervention fee is earned in exchange for reserving availability, planning, consultation, preparation, and intervention-related professional services, and is non-refundable once this Agreement is signed.
4. Full payment is due before substantive planning begins unless Interventionist agrees otherwise in writing.
5. Additional in-person days or services outside the included scope may be billed separately at rates disclosed in writing.

Travel and Additional Expenses
Unless expressly included in writing, travel, lodging, airfare, rental car, mileage, parking, tolls, and similar out-of-pocket expenses are separate from the intervention fee. Client is responsible for approved travel-related expenses actually incurred. Interventionist may require advance payment for estimated travel costs.

Cancellation and Non-Refundability
Because Interventionist commits professional time, scheduling capacity, and preparation resources immediately upon execution, the intervention fee is non-refundable after signing. If Client cancels, materially delays, withholds needed cooperation, compromises the intervention plan, or otherwise prevents performance, all amounts paid remain non-refundable.

Termination
Interventionist may suspend or terminate services if, in Interventionist's reasonable judgment:
1. Safety concerns arise;
2. Client materially breaches this Agreement;
3. Client or family materially fails to follow necessary planning instructions;
4. Material information was withheld or misrepresented;
5. Continued services become unsafe, unethical, or impracticable.
Except in the case of Interventionist's gross negligence or willful misconduct, Client agrees that such termination will not create liability for Interventionist and will not make the fee refundable.

No Guarantees / Risk Acknowledgment
Client understands that intervention services involve uncertainty, emotional difficulty, and risks associated with Participant behavior, family dynamics, treatment refusal, relapse, discharge, or non-compliance. Interventionist makes no representation or warranty that the Participant will accept help, enter treatment, stay in treatment, or maintain recovery.

Privacy and Communications
Interventionist will handle information in a professionally responsible manner and will use reasonable efforts to respect applicable privacy obligations. Client understands that treatment providers and others may require signed releases before sharing protected information. Interventionist cannot guarantee disclosure from third parties without appropriate consent.

Release / Limitation / Indemnity
To the fullest extent permitted by law, Client releases and agrees to hold harmless Interventionist and Interventionist's agents from claims, losses, or damages arising from Participant conduct, family conduct, third-party acts, treatment-provider decisions, or the inherent uncertainties of intervention services, except to the extent caused by Interventionist's gross negligence or willful misconduct. Client further agrees to indemnify Interventionist against third-party claims arising from Client's or Participant's conduct related to the services, except to the extent caused by Interventionist's gross negligence or willful misconduct.

Dispute Resolution / Governing Law
This Agreement is governed by Oregon law, without regard to conflict-of-law principles. Any dispute arising out of or relating to this Agreement shall be resolved by binding arbitration before a single arbitrator under applicable AAA rules in Deschutes County, Oregon, unless the parties agree otherwise in writing. If the arbitration provision is found unenforceable, exclusive venue shall lie in the state or federal courts located in Oregon. The prevailing party is entitled to recover reasonable attorneys' fees and costs to the extent permitted by law.

General Terms
1. This Agreement is the entire agreement between the parties regarding the subject matter hereof.
2. Any amendment must be in writing.
3. If any provision is held unenforceable, the remaining provisions remain in effect.
4. Electronic signatures and records are binding.

Acknowledgment
By signing, Client confirms that Client has read this Agreement, understands it, had the opportunity to ask questions, and voluntarily agrees to its terms.`;

/** The agreement body for one family, with their fee written into the fee clause. */
export function buildInterventionContractBody(amounts: AgreementAmounts): string {
  return contractBody(INTERVENTION_CONTRACT_VERSION, [interventionFeeClause(amounts), CHECKOUT_CLAUSE]);
}

export const LEGACY_INTERVENTION_CONTRACT_TEXT = contractBody(LEGACY_INTERVENTION_CONTRACT_VERSION, LEGACY_FEE_CLAUSES);

const bodyForVersion = (version: string, amounts: AgreementAmounts): string | null => {
  if (version === INTERVENTION_CONTRACT_VERSION) return buildInterventionContractBody(amounts);
  if (version === LEGACY_INTERVENTION_CONTRACT_VERSION) return LEGACY_INTERVENTION_CONTRACT_TEXT;
  return null;
};

export const CLIENT_TERMS_MARKER = "--- CLIENT-SPECIFIC TERMS ---";
export const MAX_CASE_NOTES_LENGTH = 1200;

export type InterventionAgreementFields = {
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  lovedOneName: string;
  relationship: string;
  lovedOneDateOfBirth?: string | null;
  referralSource?: string | null;
  baseAmountCents: number;
  discountCode?: string | null;
  discountCents: number;
  finalAmountCents: number;
  signerName: string;
  notes?: string | null;
};

// The labels, in order, of the client-specific lines that follow the agreement body.
const TERM_LABELS = [
  "Client Name",
  "Client Email",
  "Client Phone",
  "Loved One Name",
  "Relationship to Loved One",
  "Loved One Date of Birth",
  "Referral Source",
  "Base Intervention Fee",
  "Discount Code",
  "Discount Applied",
  "Final Intervention Fee Due",
  "Signed By",
  "Case Notes",
] as const;

const clean = (value: string | null | undefined) => (value ?? "").trim();

/** The complete text a client reviews and signs: the agreement body plus their own terms. */
export function buildInterventionAgreementText(
  fields: InterventionAgreementFields,
  version: string = INTERVENTION_CONTRACT_VERSION,
): string {
  const body = bodyForVersion(version, fields);
  if (body === null) throw new Error(`Unknown agreement version: ${version}`);
  return [
    body,
    "",
    CLIENT_TERMS_MARKER,
    `Client Name: ${fields.clientName}`,
    `Client Email: ${fields.clientEmail}`,
    `Client Phone: ${fields.clientPhone}`,
    `Loved One Name: ${fields.lovedOneName}`,
    `Relationship to Loved One: ${fields.relationship}`,
    `Loved One Date of Birth: ${clean(fields.lovedOneDateOfBirth) || "Not provided"}`,
    `Referral Source: ${clean(fields.referralSource) || "Not provided"}`,
    `Base Intervention Fee: ${formatUsdFromCents(fields.baseAmountCents)}`,
    `Discount Code: ${clean(fields.discountCode) || "None"}`,
    `Discount Applied: ${formatUsdFromCents(fields.discountCents)}`,
    `Final Intervention Fee Due: ${formatUsdFromCents(fields.finalAmountCents)}`,
    `Signed By: ${fields.signerName}`,
    `Case Notes: ${clean(fields.notes) || "None"}`,
  ].join("\n");
}

export type AgreementExpectation = {
  clientName: string;
  clientEmail: string;
  signerName: string;
  baseAmountCents: number;
  discountCode: string | null;
  discountCents: number;
  finalAmountCents: number;
};

export type AgreementVerification =
  | { ok: true; text: string; terms: Record<string, string> }
  | { ok: false; reason: string };

/**
 * Checks that a submitted agreement is the unmodified agreement body for its version (with
 * the server-approved fee written into the fee clause) followed by exactly the expected
 * client-specific lines, with the approved fee, code and signer. Anything else (edited
 * clauses, extra lines, a different amount) is rejected, so the stored record can only ever
 * be the real agreement.
 */
export function verifyInterventionAgreementText(
  submitted: unknown,
  expected: AgreementExpectation,
  version: string = INTERVENTION_CONTRACT_VERSION,
): AgreementVerification {
  if (typeof submitted !== "string") return { ok: false, reason: "missing agreement text" };
  const body = bodyForVersion(version, expected);
  if (body === null) return { ok: false, reason: "unknown agreement version" };
  const text = submitted.replace(/\r\n?/g, "\n").trim();
  const prefix = `${body}\n\n${CLIENT_TERMS_MARKER}\n`;
  if (!text.startsWith(prefix)) return { ok: false, reason: "agreement body was changed" };

  const lines = text.slice(prefix.length).split("\n");
  const terms: Record<string, string> = {};
  for (let i = 0; i < TERM_LABELS.length; i++) {
    const label = TERM_LABELS[i];
    const isLast = i === TERM_LABELS.length - 1;
    // Case notes are the last entry and may span several lines.
    const line = isLast ? lines.slice(i).join("\n") : lines[i];
    if (typeof line !== "string" || !line.startsWith(`${label}: `)) {
      return { ok: false, reason: `missing or out-of-order line: ${label}` };
    }
    const value = line.slice(label.length + 2).trim();
    if (!value) return { ok: false, reason: `empty value: ${label}` };
    terms[label] = value;
  }

  const same = (a: string, b: string) => a.trim() === b.trim();
  if (!same(terms["Client Name"], expected.clientName)) return { ok: false, reason: "client name mismatch" };
  if (terms["Client Email"].toLowerCase() !== expected.clientEmail.trim().toLowerCase()) {
    return { ok: false, reason: "client email mismatch" };
  }
  if (!same(terms["Signed By"], expected.signerName)) return { ok: false, reason: "signer name mismatch" };
  if (terms["Base Intervention Fee"] !== formatUsdFromCents(expected.baseAmountCents)) {
    return { ok: false, reason: "base fee mismatch" };
  }
  if (terms["Discount Code"] !== (expected.discountCode || "None")) return { ok: false, reason: "discount code mismatch" };
  if (terms["Discount Applied"] !== formatUsdFromCents(expected.discountCents)) {
    return { ok: false, reason: "discount amount mismatch" };
  }
  if (terms["Final Intervention Fee Due"] !== formatUsdFromCents(expected.finalAmountCents)) {
    return { ok: false, reason: "final fee mismatch" };
  }
  if (terms["Case Notes"].length > MAX_CASE_NOTES_LENGTH + 50) return { ok: false, reason: "case notes too long" };
  return { ok: true, text, terms };
}
