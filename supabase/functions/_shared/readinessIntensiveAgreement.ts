// Single source of truth for the Family Readiness Intensive Agreement.
//
// Imported by BOTH the website (via src/lib/contracts.ts) and the `contracts` Edge Function.
// The server rebuilds the agreement from what it knows (client, signer, session, fee) and only
// stores a signed copy that matches it exactly. Keep this file free of imports and of
// browser/Deno-only APIs so both sides can load it. If the wording changes, bump
// READINESS_INTENSIVE_AGREEMENT_VERSION.

export const READINESS_INTENSIVE_AGREEMENT_VERSION = "fri-v2";
export const READINESS_INTENSIVE_FEE_CENTS = 250000;
const FEE_LABEL = "$2,500.00";

const TERMS_MARKER = "--- CLIENT-SPECIFIC TERMS ---";

const AGREEMENT_BODY = `FAMILY READINESS INTENSIVE AGREEMENT

Version: ${READINESS_INTENSIVE_AGREEMENT_VERSION}

Freedom Interventions
Matt Brown, CIP
FreedomInterventions.com
(458) 298-8000

This Family Readiness Intensive Agreement (the "Agreement") is entered into between Freedom Interventions ("Consultant") and the person who signs this Agreement ("Client"). The person the family is concerned about is referred to as the "Loved One." The Loved One is not a party to this Agreement and is not Consultant's client.

1. Purpose
The Family Readiness Intensive is a consulting and coaching service for families. Its purpose is to evaluate the family's situation and readiness, align the family around a plan, and give Client clear next-step recommendations concerning a Loved One struggling with substance use or related behavioral health concerns.

2. What Is Included
The fee covers the following, and nothing else:
a. One private consultation session of up to 90 minutes with Matt Brown, held by Zoom unless Consultant agrees to another arrangement (the "Session");
b. Review of the family situation and background information that Client provides;
c. A customized family action plan based on the information Client provides;
d. A bottom lines, boundaries, and leverage worksheet;
e. Treatment options for the family to consider, based on the situation and budget Client describes;
f. Communication scripts or talking points for the family members involved;
g. Follow-up support for 7 consecutive calendar days beginning the day after the Session (the "Support Period"), by Zoom, phone, text, or email;
h. Access to a recording of the Session, so Client can review it later and use it as a reminder of the plan.
Follow-up support means reasonable communication with Consultant about carrying out the family's plan. Consultant responds as promptly as scheduling reasonably allows. Follow-up support is not an on-call, emergency, or around-the-clock service. The Support Period ends after its seventh day whether or not Client has used it; unused support does not carry over and has no cash value.

3. What Is Not Included
Unless Consultant agrees in a separate written agreement, this Agreement does not include:
a. Planning, rehearsing, or conducting an intervention;
b. Any in-person meeting, travel, or on-site service;
c. Services provided directly to the Loved One;
d. Treatment placement, admission, transport, or case management;
e. Additional sessions, or support after the Support Period ends;
f. Medical, psychiatric, psychological, therapeutic, legal, or financial services;
g. Crisis or emergency response.
If Client later engages Consultant for an intervention or any other service, that service requires its own agreement and its own fee. The fee paid under this Agreement is not credited toward any other service unless Consultant says so in writing.

4. Fee and Payment
The fee for the Family Readiness Intensive is ${FEE_LABEL}, due in full when this Agreement is signed. Services begin only after this Agreement is signed and payment has been successfully processed. The Session time Client selected is confirmed once payment is complete.

5. Fee Is Nonrefundable
Consultant reserves time, prepares for Client's matter, provides specialized advisory services, and makes follow-up support available in reliance on this Agreement. For that reason the fee is earned when paid and is nonrefundable once this Agreement is signed and payment is processed, including where:
a. Client later decides not to proceed;
b. Client does not attend, or does not fully take part in, the Session;
c. Client does not use some or all of the Support Period;
d. Client or the family concludes that the family is not ready;
e. The Loved One refuses help or treatment;
f. The family chooses not to move forward with any further services.
The one exception: if Consultant is unable to hold the Session and cannot offer Client a reasonable replacement time, Consultant will refund the fee, and that refund is Client's only remedy.
Client agrees not to initiate a chargeback, payment dispute, or reversal where Consultant has made the agreed time, guidance, and support available.

6. Scheduling, Rescheduling, and Missed Sessions
Client selects the Session time when booking. If Client needs to reschedule, Client will give Consultant as much notice as possible, and at least 24 hours whenever reasonably able. Consultant will make reasonable efforts to offer a new time, but cannot guarantee Client's preferred timeline. If Client misses the Session without notice, or arrives too late for the Session to reasonably be held, Consultant may treat the Session as delivered or, at Consultant's discretion, offer a new time. The Session must be held within 60 days after this Agreement is signed unless Consultant agrees otherwise in writing; after that, Consultant's obligations under this Agreement end and the fee remains nonrefundable.

7. What Consultant Expects From Client and the Family
Client agrees to:
a. Give accurate and complete information to the best of Client's knowledge, including any known safety risks, medical or psychiatric concerns, legal matters, and any history of violence, self-harm, or overdose;
b. Attend the Session on time, from a private setting, and take part honestly and in good faith;
c. Decide which family members or other people take part, make sure they understand these terms, and be responsible for their participation;
d. Follow Consultant's guidance about what to share with the Loved One, and when, so the plan is not undermined;
e. Communicate respectfully. Consultant may end a Session or a conversation that becomes abusive or threatening;
f. Not make Client's own recording of the Session or of any call without Consultant's prior consent;
g. Use follow-up support during the Support Period, for matters related to the family's plan;
h. Make the family's own decisions. Consultant gives recommendations; Client and the family decide whether and how to act on them and are responsible for those decisions and their results;
i. Call 911 or the appropriate emergency or crisis service in any emergency, and not rely on Consultant for emergency help.
Client confirms that Client is at least 18 years old, may lawfully share the information Client provides about the Loved One and others, and has authority to sign this Agreement. Consultant's obligations under this Agreement are owed to Client only.

8. No Guarantee of Outcome
Consultant does not and cannot guarantee any specific outcome, including that:
a. The Loved One will accept help or enter treatment;
b. A family intervention will take place;
c. Any particular relationship, treatment, or recovery result will follow.
Consultant's recommendations are based on the information Client provides and on Consultant's professional experience. Client understands that situations involving addiction and mental health are unpredictable and carry risks, including that the Loved One may react badly, that relationships may be strained, and that the Loved One's condition may worsen whatever the family does.

9. Not Medical, Clinical, or Legal Services
Under this Agreement, Consultant provides consulting and coaching only. Consultant does not provide medical care, psychiatric or psychological treatment, psychotherapy, diagnosis, legal advice, or emergency services, and no doctor-patient, therapist-client, or attorney-client relationship is created. Treatment options that Consultant discusses are informational. Client is responsible for evaluating and choosing any treatment provider, and Consultant is not responsible for the acts, omissions, or results of any treatment provider or other third party. If there is an immediate safety risk, medical emergency, overdose concern, or psychiatric crisis, Client should contact 911 or appropriate emergency services immediately.

10. Confidentiality and Communications
Consultant will use reasonable discretion regarding information shared by Client, subject to legal, ethical, safety, and practical limitations. Consultant may disclose information when required by law, or when Consultant reasonably believes disclosure is necessary to prevent serious harm to any person. Consultant cannot obtain information about the Loved One from treatment providers or others without appropriate signed releases. Client agrees to communicate with Consultant by Zoom, phone, text, and email, and understands that electronic communications and virtual meetings carry privacy and security risks that cannot be entirely eliminated.

11. Recording of the Session
Client consents to Consultant making an audio and video recording of the Session. After the Session, Consultant will give Client access to the recording so that Client can review it later and use it as a reminder of the plan. Client agrees to tell every person Client brings to the Session, before it begins, that the Session is recorded; anyone who takes part after being told consents to the recording. The recording is for the private use of Client and the family members who took part. Client will not post, publish, or share it with anyone else without Consultant's written consent. Consultant may keep the recording in its records, chooses how the recording is made available, and is not required to keep it available indefinitely.

12. Ending Services
Consultant may suspend or end services if, in Consultant's reasonable judgment:
a. Safety concerns arise;
b. Material information was withheld or misrepresented;
c. Client or a participant is abusive or threatening;
d. Client materially breaches this Agreement;
e. Continuing would be unsafe, unethical, or impracticable.
Except in the case of Consultant's gross negligence or willful misconduct, ending services for any of these reasons does not create liability for Consultant and does not make the fee refundable.

13. Release and Limitation of Liability
To the fullest extent permitted by law:
a. Client releases and agrees to hold harmless Consultant and Consultant's agents from claims, losses, or damages arising from the conduct of the Loved One, the family, or third parties, from treatment-provider decisions, or from decisions that Client or the family make, except to the extent caused by Consultant's gross negligence or willful misconduct;
b. Consultant's total liability arising out of this Agreement or the services is limited to the fee Client paid under this Agreement;
c. Consultant is not liable for indirect, incidental, special, or consequential damages;
d. Client agrees to indemnify Consultant against third-party claims arising from the conduct of Client or of the family members and others Client involves, except to the extent caused by Consultant's gross negligence or willful misconduct.

14. Governing Law and Disputes
This Agreement is governed by Oregon law, without regard to conflict-of-law principles. Any dispute arising out of or relating to this Agreement or the services shall be resolved by binding arbitration before a single arbitrator under applicable AAA rules in Deschutes County, Oregon, unless the parties agree otherwise in writing. If the arbitration provision is found unenforceable, exclusive venue shall lie in the state or federal courts located in Oregon. The prevailing party is entitled to recover reasonable attorneys' fees and costs to the extent permitted by law.

15. General Terms
a. This Agreement is the entire agreement between the parties about the Family Readiness Intensive. It replaces prior discussions, website descriptions, and marketing materials about this service.
b. Any change to this Agreement must be in writing.
c. If any provision is held unenforceable, the remaining provisions remain in effect.
d. Electronic signatures and records are binding.
e. Client may not transfer this Agreement or the services to another person without Consultant's written consent.

16. Acceptance
By signing, Client confirms that Client has read this Agreement, had the opportunity to ask questions, understands it, and voluntarily agrees to its terms, including that the fee is nonrefundable and that the Session will be recorded.`;

// The wording signed by pages published before fri-v2. A family on such a page read this text,
// so it is what must be stored for them; the server keeps accepting it, unchanged, as fri-v1.
export const LEGACY_READINESS_INTENSIVE_AGREEMENT_VERSION = "fri-v1";
export const LEGACY_READINESS_INTENSIVE_AGREEMENT_TEXT = `FAMILY READINESS INTENSIVE AGREEMENT

Freedom Interventions
Matt Brown
FreedomInterventions.com
(458) 298-8000

This Family Readiness Intensive Agreement ("Agreement") is entered into by and between Freedom Interventions ("Consultant") and the undersigned client ("Client").

1. Services
Client is engaging Consultant for a Family Readiness Intensive focused on evaluating the family system, current crisis dynamics, intervention readiness, communication strategy, boundary guidance, and immediate next-step recommendations relating to a loved one struggling with substance use or related behavioral health concerns.

The Family Readiness Intensive includes:
• one 90-minute consultation session, typically by Zoom unless otherwise arranged
• review of the family situation and relevant background shared by Client
• strategic guidance and recommendations
• up to 7 days of reasonable follow-up support by phone, Zoom, text, or email, at Consultant’s discretion and subject to scheduling availability

2. Fee
The fee for the Family Readiness Intensive is $2,500.00.

Client understands and agrees that this fee is earned in exchange for Consultant reserving time, providing specialized professional guidance, and making availability and follow-up support available to Client.

3. Payment Terms
Payment is due in full at the time of signing unless otherwise stated in writing by Consultant.

No services are guaranteed to begin until this Agreement is signed and payment has been successfully processed.

4. No Guarantee of Outcome
Client understands that Consultant does not and cannot guarantee any specific outcome, including but not limited to:
• that a loved one will accept help
• that a loved one will enter treatment
• that a family intervention will occur
• that any particular relationship, treatment, or recovery result will follow

Consultant agrees only to provide professional guidance, experience-based recommendations, and agreed support services.

5. Nonrefundable Fee
Client acknowledges that the Family Readiness Intensive requires Consultant to reserve time, prepare for the matter, provide specialized advisory services, and make follow-up availability available.

Accordingly, all fees paid under this Agreement are nonrefundable once the Agreement is signed and payment is processed, including in circumstances where:
• Client later decides not to proceed
• Client does not attend or fully participate
• Client believes the family is not ready
• the loved one refuses help or treatment
• the family elects not to move forward with any further services

Client agrees not to initiate a chargeback, payment dispute, or reversal based on dissatisfaction with outcome alone where Consultant has made the agreed professional time, guidance, and support available.

6. Scheduling and Rescheduling
Consultant will make reasonable efforts to schedule the session promptly. If Client needs to reschedule, Client agrees to provide as much notice as possible. Consultant will make reasonable efforts to accommodate a rescheduled session, but availability is not guaranteed on Client’s preferred timeline.

7. Client Responsibility
Client agrees to provide accurate information to the best of their knowledge and to participate honestly and in good faith. Client understands that the quality of strategic guidance may depend in part on the completeness and accuracy of the information provided.

8. Not Medical or Legal Advice
Consultant does not provide medical care, psychiatric treatment, legal advice, or emergency services. If there is an immediate safety risk, medical emergency, overdose concern, or psychiatric crisis, Client should contact 911 or appropriate emergency services immediately.

9. Confidentiality
Consultant will use reasonable discretion regarding information shared by Client, subject to legal, ethical, safety, and practical limitations. Electronic communications and virtual meetings carry inherent privacy and security risks that cannot be entirely eliminated.

10. Entire Agreement
This Agreement reflects the entire understanding between the parties regarding the Family Readiness Intensive and supersedes prior discussions relating to this specific service, unless modified in writing.

11. Acceptance
By signing below, Client acknowledges that Client has read this Agreement, understands it, and agrees to its terms, including the nonrefundable nature of the fee.`;

export type ReadinessIntensiveAgreementFields = {
  clientName: string;
  clientEmail: string;
  signerName: string;
  /** Session date as yyyy-MM-dd and time as HH:mm, both in Pacific Time (the provider's zone). */
  sessionDate: string;
  sessionTime: string;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "January 5, 2027 at 10:00 AM Pacific Time", from the booking's own date and time strings. */
export function formatSessionLabel(sessionDate: string, sessionTime: string): string {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sessionDate.trim());
  const time = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(sessionTime.trim());
  if (!date || !time) return `${sessionDate.trim()} ${sessionTime.trim()} Pacific Time`;
  const month = MONTHS[Number(date[2]) - 1] ?? date[2];
  const hour = Number(time[1]);
  const clock = `${hour % 12 === 0 ? 12 : hour % 12}:${time[2]} ${hour < 12 ? "AM" : "PM"}`;
  return `${month} ${Number(date[3])}, ${date[1]} at ${clock} Pacific Time`;
}

/** The complete text a client reviews and signs: the agreement plus their own terms. */
export function buildReadinessIntensiveAgreementText(fields: ReadinessIntensiveAgreementFields): string {
  return [
    AGREEMENT_BODY,
    "",
    TERMS_MARKER,
    `Client Name: ${fields.clientName.trim()}`,
    `Client Email: ${fields.clientEmail.trim().toLowerCase()}`,
    `Session Selected at Signing: ${formatSessionLabel(fields.sessionDate, fields.sessionTime)}`,
    `Fee: ${FEE_LABEL}`,
    `Signed By: ${fields.signerName.trim()}`,
  ].join("\n");
}

export type ReadinessIntensiveVerification = { ok: true; text: string } | { ok: false; reason: string };

/**
 * A submitted agreement is accepted only if it is exactly the current agreement for this
 * client, signer and session, or exactly the earlier fri-v1 wording. Edited clauses, a
 * different fee or added lines never match.
 */
export function verifyReadinessIntensiveAgreementText(
  submitted: unknown,
  version: string,
  expected: ReadinessIntensiveAgreementFields,
): ReadinessIntensiveVerification {
  if (typeof submitted !== "string") return { ok: false, reason: "missing agreement text" };
  const text = submitted.replace(/\r\n?/g, "\n").trim();
  if (version === READINESS_INTENSIVE_AGREEMENT_VERSION) {
    if (!expected.signerName.trim()) return { ok: false, reason: "missing signer" };
    return text === buildReadinessIntensiveAgreementText(expected) ? { ok: true, text } : { ok: false, reason: "agreement was changed" };
  }
  if (version === LEGACY_READINESS_INTENSIVE_AGREEMENT_VERSION) {
    return text === LEGACY_READINESS_INTENSIVE_AGREEMENT_TEXT ? { ok: true, text } : { ok: false, reason: "agreement was changed" };
  }
  return { ok: false, reason: "unknown agreement version" };
}
