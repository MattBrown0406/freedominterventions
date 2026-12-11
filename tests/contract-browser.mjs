// Browser checks for the private agreement page (/start-contract).
// Every request that leaves the page is intercepted: the "server" and "Square" below are
// synthetic, so no contract, charge or email is ever created.
//
//   npm run build:client && npm run preview -- --host 127.0.0.1 --port 4377
//   ORIGIN=http://127.0.0.1:4377 node tests/contract-browser.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const origin = process.env.ORIGIN || 'http://127.0.0.1:4377';
const CODE = 'FREEDOM-TEST-CODE';
const ISSUED_TO = 'jane@example.com';
const CHECKOUT_URL = 'https://square.test/pay/order-1';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, headless: true });

// Opens the page with a synthetic backend. `server` picks the behaviour of each action.
async function open(path, server = {}) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const calls = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.href === CHECKOUT_URL) return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Synthetic Square checkout</h1>' });
    if (!url.pathname.includes('/functions/v1/contracts')) return route.abort();
    const body = route.request().postDataJSON();
    calls.push(body);
    const reply = (status, json) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
    if (body.action === 'validate-discount-code') {
      if (server.validate) return reply(...server.validate(body));
      const quote = { success: true, baseAmountCents: 500000, discountCents: 0, finalAmountCents: 500000 };
      const standard = { success: true, baseAmountCents: 950000, discountCents: 0, finalAmountCents: 950000, discountCode: null };
      if (body.discountCode !== CODE) return reply(200, { ...standard, codeStatus: 'invalid', codeMessage: "We don't recognize that code." });
      if (body.clientEmail && body.clientEmail !== ISSUED_TO) {
        return reply(200, { ...standard, codeStatus: 'email_mismatch', codeMessage: 'This code was issued to a different email address (j***@e***.com).' });
      }
      return reply(200, { ...quote, discountCode: CODE, codeStatus: 'valid', codeMessage: null });
    }
    if (body.action === 'create-contract') {
      const amount = Number(/Final Intervention Fee Due: \$([\d,]+)/.exec(body.agreementText)[1].replace(/,/g, '')) * 100;
      return reply(200, { success: true, contract: { id: 'synthetic-contract', amount_cents: amount } });
    }
    if (body.action === 'create-payment-link') return reply(200, { success: true, checkoutUrl: CHECKOUT_URL });
    if (body.action === 'mark-paid') return reply(...(server.markPaid ? server.markPaid(calls.filter((c) => c.action === 'mark-paid').length) : [200, { success: true }]));
    return reply(400, { error: 'unexpected action' });
  });
  await page.goto(`${origin}${path}`);
  return { page, calls, close: () => context.close() };
}

async function fillForm(page, email = ISSUED_TO) {
  await page.getByLabel('Client full name').fill('Jane Doe');
  await page.getByLabel('Client email').fill(email);
  await page.getByLabel('Client phone').fill('(555) 555-0100');
  await page.getByLabel('Relationship to loved one').fill('Mother');
  await page.getByLabel('Loved one’s name').fill('John Doe');
  await page.getByLabel('Signer full legal name').fill('Jane Q. Doe');
  await page.getByRole('checkbox').check();
}

const amountDue = (page) => page.locator('p', { hasText: /^Amount due$/ }).locator('xpath=..');
const signButton = (page) => page.getByRole('button', { name: /Sign and continue to pay|Continue to secure signature/ });

try {
  {
    // The emailed link shows that family's price, keeps it while they type, and charges it.
    const { page, calls, close } = await open(`/start-contract?code=${CODE}`);
    await page.getByText('Code applied.').waitFor();
    assert.match(await amountDue(page).innerText(), /\$5,000/);
    assert.equal(await page.getByText('Your agreement amount').count() > 0, true);

    // A half-typed email must never flip the quote to the standard fee.
    await page.getByLabel('Client email').pressSequentially('jane@exa', { delay: 20 });
    await page.waitForTimeout(600);
    assert.match(await amountDue(page).innerText(), /\$5,000/);
    assert.doesNotMatch(await amountDue(page).innerText(), /9,500/);
    assert(!calls.some((c) => c.action === 'validate-discount-code' && c.clientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.clientEmail)), 'no partial emails are sent');

    await fillForm(page);
    // The agreement the signer reads shows what they typed, live.
    const agreement = await page.getByLabel('Agreement text').inputValue();
    assert.match(agreement, /Client Name: Jane Doe\n/);
    assert.match(agreement, /Loved One Name: John Doe\n/);
    assert.match(agreement, /Final Intervention Fee Due: \$5,000\n/);
    // This family's fee is written into the agreement's own fee clause, not just listed below it.
    assert(agreement.includes('1. The fee for the intervention services under this Agreement is $5,000.00 (the "Intervention Fee").'));
    assert.doesNotMatch(agreement, /9,500/);
    assert.match(agreement, /Signed By: Jane Q\. Doe\n/);

    await page.getByRole('button', { name: 'Sign and continue to pay $5,000' }).click();
    await page.waitForURL(CHECKOUT_URL);
    const created = calls.find((c) => c.action === 'create-contract');
    assert.equal(created.discountCode, CODE);
    assert.equal(created.agreementText, agreement);
    assert.equal(created.clientEmail, ISSUED_TO);
    assert(created.contractPdfBase64.length > 1000, 'a PDF copy is still sent for older servers');
    const link = calls.find((c) => c.action === 'create-payment-link');
    assert.equal(link.contractId, 'synthetic-contract');
    console.log('PASS personal code: quoted, signed and sent to checkout at $5,000');
    await close();
  }

  {
    // Wrong email: explained on the page, cannot sign, nothing is created.
    const { page, calls, close } = await open(`/start-contract?code=${CODE}`);
    await page.getByText('Code applied.').waitFor();
    await fillForm(page, 'someone.else@example.com');
    await page.getByText(/issued to a different email address/).first().waitFor();
    assert.equal(await signButton(page).isDisabled(), true);
    assert.doesNotMatch(await amountDue(page).innerText(), /9,500/);
    assert.equal(await page.getByLabel('Agreement text').count(), 0);
    assert(!calls.some((c) => c.action === 'create-contract' || c.action === 'create-payment-link'));
    // Correcting the email restores the quote.
    await page.getByLabel('Client email').fill(ISSUED_TO);
    await page.getByText('Code applied.').waitFor();
    assert.equal(await signButton(page).isDisabled(), false);
    console.log('PASS wrong email: blocked with a reason, never quoted the standard fee');
    await close();
  }

  {
    // A code the server stops accepting between quote and signing is caught at signing.
    let valid = true;
    const { page, calls, close } = await open(`/start-contract?code=${CODE}`, {
      validate: () => valid
        ? [200, { success: true, baseAmountCents: 500000, discountCents: 0, finalAmountCents: 500000, discountCode: CODE, codeStatus: 'valid' }]
        : [200, { success: true, baseAmountCents: 950000, discountCents: 0, finalAmountCents: 950000, discountCode: null, codeStatus: 'expired', codeMessage: 'This code has expired.' }],
    });
    await page.getByText('Code applied.').waitFor();
    await fillForm(page);
    await page.getByText('Code applied.').waitFor();
    valid = false;
    await signButton(page).click();
    await page.getByText('This code has expired.').first().waitFor();
    assert(!calls.some((c) => c.action === 'create-contract'));
    console.log('PASS expired at signing: stopped before any contract or charge');
    await close();
  }

  {
    // An older server (no status in its reply) still works, and still blocks an unknown code.
    const { page, close } = await open(`/start-contract?code=${CODE}`, {
      validate: (body) => [200, body.discountCode === CODE
        ? { success: true, baseAmountCents: 500000, discountCents: 0, finalAmountCents: 500000, discountCode: CODE }
        : { success: true, baseAmountCents: 950000, discountCents: 0, finalAmountCents: 950000, discountCode: null }],
    });
    await page.getByText('Code applied.').waitFor();
    assert.match(await amountDue(page).innerText(), /\$5,000/);
    await page.getByLabel('Private code (if provided)').fill('WRONG-CODE');
    await page.getByText(/couldn't apply that code/).first().waitFor();
    assert.equal(await signButton(page).isDisabled(), true);
    console.log('PASS older server replies: quote shown, unknown code blocked');
    await close();
  }

  {
    // If the code check itself fails, the page says so and does not fall back to $9,500.
    const { page, close } = await open(`/start-contract?code=${CODE}`, { validate: () => [500, { error: 'Service unavailable' }] });
    await page.getByText('Service unavailable').first().waitFor();
    assert.equal(await signButton(page).isDisabled(), true);
    assert.doesNotMatch(await amountDue(page).innerText(), /9,500/);
    console.log('PASS code check failure: blocked, no silent standard fee');
    await close();
  }

  {
    // No code: the standard agreement at the standard fee.
    const { page, calls, close } = await open('/start-contract');
    assert.match(await amountDue(page).innerText(), /\$9,500/);
    await fillForm(page);
    await page.getByRole('button', { name: 'Sign and continue to pay $9,500' }).click();
    await page.waitForURL(CHECKOUT_URL);
    const created = calls.find((c) => c.action === 'create-contract');
    assert.equal(created.discountCode, null);
    assert.match(created.agreementText, /Discount Code: None\n/);
    assert(created.agreementText.includes('under this Agreement is $9,500.00 (the "Intervention Fee").'));
    assert(!calls.some((c) => c.action === 'validate-discount-code'));
    console.log('PASS no code: standard agreement at $9,500');
    await close();
  }

  {
    // Back from Square: one clear confirmation, even if Square needs a moment.
    const { page, calls, close } = await open('/start-contract?contract_status=success&contract_id=synthetic-contract', {
      markPaid: (attempt) => attempt < 3 ? [402, { success: false, paid: false }] : [200, { success: true }],
    });
    await page.getByRole('heading', { name: 'Confirming your payment…' }).waitFor();
    await page.getByRole('heading', { name: 'Agreement signed and payment received' }).waitFor({ timeout: 20000 });
    assert.equal(await page.getByLabel('Client full name').count(), 0, 'the empty form is not shown after paying');
    assert.equal(calls.filter((c) => c.action === 'mark-paid').length, 3);
    assert.equal(new URL(page.url()).search, '');
    console.log('PASS return from Square: confirmed after a short wait');
    await close();
  }

  {
    // Square never confirms: say so plainly, warn against paying twice, offer a re-check.
    const { page, calls, close } = await open('/start-contract?contract_status=success&contract_id=synthetic-contract', {
      markPaid: () => [402, { success: false, paid: false }],
    });
    await page.getByRole('heading', { name: 'We’re still confirming your payment' }).waitFor({ timeout: 40000 });
    await page.getByText(/please do not pay again/).waitFor();
    assert.match(page.url(), /contract_id=synthetic-contract/);
    const before = calls.filter((c) => c.action === 'mark-paid').length;
    await page.getByRole('button', { name: 'Check again' }).click();
    await page.getByRole('heading', { name: 'Confirming your payment…' }).waitFor();
    await page.waitForTimeout(500);
    assert(calls.filter((c) => c.action === 'mark-paid').length > before);
    console.log('PASS return from Square: unconfirmed payment is explained, with a re-check');
    await close();
  }

  {
    // A cancelled agreement is not presented as paid.
    const { page, close } = await open('/start-contract?contract_status=success&contract_id=synthetic-contract', {
      markPaid: () => [409, { success: false, error: 'This agreement is no longer active. Please contact Freedom Interventions at (458) 298-8000.' }],
    });
    await page.getByRole('heading', { name: 'Please contact us about this agreement' }).waitFor();
    assert.equal(await page.getByText('Agreement signed and payment received').count(), 0);
    console.log('PASS return from Square: inactive agreement is not shown as paid');
    await close();
  }
} finally {
  await browser.close();
}
