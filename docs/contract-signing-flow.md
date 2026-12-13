# Private agreement flow (send, sign, pay)

How a family signs the Intervention Services Agreement at a price set for them, and pays that
exact amount through Square.

1. **Send.** Admin dashboard, Outreach tab, "Send to Prospect": name, email, contract amount
   (whole dollars), optional discount, note, expiry. `send-prospect-contract` stores a one-time
   personal code holding the amount and emails a link to `/start-contract?code=...`.
2. **Sign.** The page asks the `contracts` function what the code is worth
   (`validate-discount-code`). The family reviews the agreement, types their legal name and
   accepts. `create-contract` verifies the text, builds the signed PDF, stores both and claims
   the code.
3. **Pay.** `create-payment-link` asks Square for a checkout of the stored amount.
4. **Confirm.** The `square-webhook` function and the family's return to the page
   (`mark-paid`) each check the payment with Square; whichever arrives first marks the
   contract paid and emails the signed PDF. The other does nothing.

Where to look: admin dashboard, Contracts tab. "Sent - waiting for signature" lists agreements
that were emailed and not yet signed; "Signed Contracts" shows each one as awaiting payment or
paid, with its PDF and signing record.

## Rules the code enforces

- **A code that can't be applied stops the flow.** Unknown, expired, already used, or issued to
  a different email: the page says which and the family cannot sign. It never falls back to the
  standard fee.
- **The agreement wording has one source**, `supabase/functions/_shared/interventionAgreement.ts`,
  used by the page and the function. The function rejects any submitted text that is not that
  wording plus the expected client lines and the approved fee. Change the wording there and bump
  `INTERVENTION_CONTRACT_VERSION`.
- **Each family's fee is written into the agreement itself.** The amount typed in "Send to
  Prospect" becomes the first sentence of "Fees and Payment" ("The fee for the intervention
  services under this Agreement is $5,000.00 ..."; with a discount, the fee, the discount and the
  total are all stated). The admin form shows that sentence before sending. The amount field
  starts empty for every family.
- **The signed PDF is built on the server** (`_shared/contractPdf.ts`) from the verified text,
  with a signing record: time, IP address, browser, and a SHA-256 fingerprint of the text. The
  same record, plus a fingerprint of the PDF, is saved under `contracts.metadata.audit`. The
  browser still uploads its own copy; it is only used if server generation fails.
- **Amounts are whole dollars**, so the fee written in the agreement always equals the charge.
- No database changes are needed for any of this.

## Family Readiness Intensive

Booked and signed inside the booking calendar (`/?type=readiness-intensive#booking`), at the
fixed $2,500 fee. Its wording lives in `supabase/functions/_shared/readinessIntensiveAgreement.ts`
and follows the same rules: the signed text names the client, the signer and the session chosen,
the function rebuilds it from its own values and stores only an exact match, and the signed PDF
with its signing record is built on the server. Change the wording there and bump
`READINESS_INTENSIVE_AGREEMENT_VERSION`.

### Pre-session family assessment

Once an intensive is paid for, the client is sent a link to the family assessment
(`/assessment?for=intensive`): in the Zoom confirmation (`send-booking-confirmation`) and in the
payment receipt (`send-contract-notification`). The link and its email wording live in
`supabase/functions/_shared/intensiveAssessment.ts`; it never carries a name or email.

The assessment is the existing intake with two planning sections (13 and 14) whose answers feed
the agreement's deliverables: the action plan, the bottom lines / boundaries / leverage
worksheet, treatment options, and communication scripts. Those answers are saved as labelled
lines on columns the `assessments` table already had, so the admin Assessments tab and PDF show
them with no database change. `submit-assessment` treats a submission as session prep when it
came from that link or a paid intensive exists for the email: the family gets a "reviewing this
before your session" confirmation and is not put in the consultation follow-up sequence.

## Earlier wording

Both files keep the wording that was live before (`2026.04.25` and `fri-v1`). A page published
before this change still shows it, and what a family read is what gets stored, under that
version. Once the new page has been published for a while, those two legacy entries can be
removed.

## Release order

The page and the functions can go live in either order: the new function accepts pages
published before this change, and the new page works against the previous function.

## Tests (nothing real is created)

```sh
# Function flow: quote, sign, pay, webhook, tampering, older pages (in-memory database, fake Square)
deno test --allow-all supabase/functions/contracts/contract_flow_test.ts

# Page behaviour in a browser, with every outside request intercepted
npm run build:client && npm run preview -- --host 127.0.0.1 --port 4377
ORIGIN=http://127.0.0.1:4377 node tests/contract-browser.mjs
ORIGIN=http://127.0.0.1:4377 node tests/intensive-agreement-browser.mjs
ORIGIN=http://127.0.0.1:4377 node tests/assessment-intensive-browser.mjs
ORIGIN=http://127.0.0.1:4377 node tests/site-resilience-browser.mjs   # blocked site data, Enter key, option buttons
ORIGIN=http://127.0.0.1:4377 node tests/insurance-card-upload-browser.mjs   # family uploads card photos on the assessment
ORIGIN=http://127.0.0.1:4377 node tests/insurance-card-admin-browser.mjs    # owner opens uploaded cards (photo and PDF)

# Assessment link in the purchase emails, and how an intensive client's assessment is handled
deno test --allow-all supabase/functions/intensive-assessment_test.ts

# Follow-up emails: who still gets one, retries after a failed send
deno test --allow-all supabase/functions/followup-processor_test.ts

# Booking edge cases: paid slot already taken, rescheduling, two families choosing one time
node scripts/test-booking-edge-cases.mjs
```
