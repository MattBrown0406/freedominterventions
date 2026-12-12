// Family Readiness Intensive: book a session, read the agreement, sign, go to checkout.
// The agreement the page shows must be exactly what it sends, and exactly what the server's
// own verifier accepts for that client, signer and session. Every outside request is
// intercepted, so nothing real is booked, signed or charged.
//
//   npm run build:client && npm run preview -- --host 127.0.0.1 --port 4377
//   ORIGIN=http://127.0.0.1:4377 node tests/intensive-agreement-browser.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const origin = process.env.ORIGIN || 'http://127.0.0.1:4377';
const CHECKOUT_URL = 'https://checkout.invalid/pay';

// The server's verifier, loaded from the same shared file the Edge Function imports.
const shared = { exports: {} };
new Function('exports', ts.transpileModule(
  fs.readFileSync(new URL('../supabase/functions/_shared/readinessIntensiveAgreement.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText)(shared.exports);
const { verifyReadinessIntensiveAgreementText, READINESS_INTENSIVE_AGREEMENT_VERSION } = shared.exports;

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'UTC', reducedMotion: 'reduce' });
  const page = await context.newPage();
  // A fixed "today" so the calendar always offers the same day.
  await page.addInitScript((timestamp) => {
    const NativeDate = Date;
    function FixedDate(...args) {
      return new.target ? Reflect.construct(NativeDate, args.length ? args : [timestamp], new.target) : new NativeDate(timestamp).toString();
    }
    Object.setPrototypeOf(FixedDate, NativeDate);
    FixedDate.prototype = NativeDate.prototype;
    FixedDate.now = () => timestamp;
    window.Date = FixedDate;
  }, new Date('2026-11-09T16:00:00Z').getTime());

  const calls = [];
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    if (request.url().startsWith(CHECKOUT_URL)) return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Synthetic checkout</h1>' });
    if (!url.pathname.includes('/functions/v1/')) return route.abort();
    const reply = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    const body = request.postDataJSON() ?? {};
    calls.push({ fn: url.pathname.split('/').pop(), ...body });
    if (url.pathname.endsWith('/square-booking')) {
      if (body.action === 'get-available-slots') return reply({ slots: ['09:00', '16:00'] });
      if (body.action === 'capture-abandoned-cart') return reply({ cartId: 'synthetic-cart' });
      return reply({});
    }
    if (url.pathname.endsWith('/contracts')) {
      if (body.action === 'create-contract') return reply({ success: true, contract: { id: 'synthetic-contract', contract_type: 'readiness-intensive', status: 'signed-awaiting-payment', amount_cents: 250000 } });
      if (body.action === 'create-payment-link') return reply({ success: true, checkoutUrl: CHECKOUT_URL });
    }
    return reply({});
  });

  await page.goto(`${origin}/?type=readiness-intensive#booking`);
  await page.getByTestId('selected-offer').waitFor();
  await page.getByRole('gridcell', { name: '10', exact: true }).click();
  // 4:00 PM Pacific on November 10, shown in this visitor's (UTC) time.
  await page.getByRole('button', { name: /Nov 11, 2026, 12:00 AM UTC/ }).click();

  await page.locator('#name').fill('  Jane Doe ');
  await page.locator('#email').fill('Jane@Example.com');
  await page.locator('#phone').fill('(555) 555-0100');
  await page.getByRole('button', { name: 'Continue to Payment', exact: true }).click();

  // The agreement step: the text names this client and session and itemises the service.
  const box = page.getByLabel('Agreement text');
  await box.waitFor();
  await page.locator('#fri-signer-name').fill('Jane Q. Doe');
  const shown = await box.inputValue();
  for (const expected of [
    '2. What Is Included',
    '3. What Is Not Included',
    '5. Fee Is Nonrefundable',
    '7. What Consultant Expects From Client and the Family',
    '11. Recording of the Session',
    'Client consents to Consultant making an audio and video recording of the Session.',
    'h. Access to a recording of the Session',
    '13. Release and Limitation of Liability',
    'The fee for the Family Readiness Intensive is $2,500.00',
    'Client Name: Jane Doe\n',
    'Client Email: jane@example.com\n',
    'Session Selected at Signing: November 10, 2026 at 4:00 PM Pacific Time\n',
    'Fee: $2,500.00\n',
    'Signed By: Jane Q. Doe',
  ]) assert(shown.includes(expected), `agreement shows: ${expected}`);

  // Signing requires both the typed name and the consent box.
  await page.getByRole('button', { name: 'Continue to Payment', exact: true }).click();
  await page.getByText('Please type your full name and accept the agreement before continuing.').waitFor();
  await page.getByText('I consent to the session being recorded.').waitFor();
  await page.locator('#fri-agreement-accepted').click();
  await page.getByRole('button', { name: 'Continue to Payment', exact: true }).click();
  await page.getByRole('button', { name: 'Continue to Square Checkout' }).click();
  await page.waitForURL(CHECKOUT_URL);

  const created = calls.find((c) => c.action === 'create-contract');
  assert(created, 'the contract is created');
  assert.equal(created.contractType, 'readiness-intensive');
  assert.equal(created.agreementVersion, READINESS_INTENSIVE_AGREEMENT_VERSION);
  assert.equal(created.agreementText, shown, 'what is sent is what was shown');
  assert.equal(created.metadata.bookingDate, '2026-11-10');
  assert.equal(created.metadata.bookingTime, '16:00');
  assert(created.contractPdfBase64.length > 1000, 'a PDF copy is still sent for older servers');

  // The server accepts exactly this text for exactly these details, and nothing else.
  const expected = {
    clientName: created.clientName,
    clientEmail: created.clientEmail,
    signerName: created.signerName,
    sessionDate: created.metadata.bookingDate,
    sessionTime: created.metadata.bookingTime,
  };
  assert.deepEqual(verifyReadinessIntensiveAgreementText(created.agreementText, created.agreementVersion, expected).ok, true);
  assert.equal(verifyReadinessIntensiveAgreementText(created.agreementText.replace('$2,500.00', '$25.00'), created.agreementVersion, expected).ok, false);
  assert.equal(verifyReadinessIntensiveAgreementText(created.agreementText, created.agreementVersion, { ...expected, sessionTime: '09:00' }).ok, false);

  const link = calls.find((c) => c.action === 'create-payment-link');
  assert.equal(link.contractId, 'synthetic-contract');
  console.log('PASS intensive: agreement shown, signed, accepted by the verifier, sent to checkout');
  await context.close();
} finally {
  await browser.close();
}
