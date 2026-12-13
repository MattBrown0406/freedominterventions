// Things that must never leave a family looking at a blank or broken page:
//   - a browser set to block site data (reading localStorage then throws),
//   - pressing Enter in the middle of the long assessment,
//   - the option buttons on the booking page and the skip link on the service-areas page.
// Every outside request is intercepted, so nothing real is submitted.
//
//   npm run build:client && npm run preview -- --host 127.0.0.1 --port 4377
//   ORIGIN=http://127.0.0.1:4377 node tests/site-resilience-browser.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const origin = process.env.ORIGIN || 'http://127.0.0.1:4377';
const DRAFT_KEY = 'fi_assessment_draft_v1';

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] });
try {
  const open = async ({ blockStorage = false } = {}) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    if (blockStorage) {
      await context.addInitScript(() => {
        const refuse = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
        Object.defineProperty(window, 'localStorage', { get: refuse, configurable: true });
        Object.defineProperty(window, 'sessionStorage', { get: refuse, configurable: true });
      });
    }
    const page = await context.newPage();
    const calls = [];
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    await page.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin) return route.continue();
      if (!url.pathname.includes('/functions/v1/')) return route.abort();
      calls.push({ name: url.pathname.split('/').pop(), body: request.postDataJSON?.() });
      const body = url.pathname.endsWith('/square-booking') ? { slots: ['10:00', '11:00'] } : { success: true, id: 'synthetic' };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    return { context, page, calls, pageErrors };
  };

  // --- 1. Site data blocked: every key page still shows its content and phone number. ---
  {
    const { context, page } = await open({ blockStorage: true });
    for (const path of ['/', '/contact', '/book', '/assessment', '/self-assessment', '/reschedule']) {
      await page.goto(`${origin}${path}`);
      await page.waitForTimeout(1500);
      const state = await page.evaluate(() => ({
        text: document.getElementById('root')?.innerText.length ?? 0,
        phones: document.querySelectorAll('a[href^="tel:"]').length,
      }));
      assert.ok(state.text > 800, `${path} is blank with site data blocked (${state.text} characters)`);
      assert.ok(state.phones > 0, `${path} shows no phone number with site data blocked`);
    }
    // Moving between pages inside the app works too.
    await page.goto(`${origin}/`);
    await page.getByRole('link', { name: /contact/i }).first().click();
    await page.waitForURL(/\/contact/);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await context.close();
    console.log('PASS site data blocked: pages still render, with the phone number');
  }

  // --- 2. Assessment: Enter in a text box moves on at most; it never submits early. ---
  {
    const { context, page, calls } = await open();
    await page.goto(`${origin}/robots.txt`);
    await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [DRAFT_KEY, JSON.stringify({
      savedAt: Date.now(),
      currentSection: 3,
      formData: {
        contactName: 'Jane Doe', contactRelationship: 'parent', contactEmail: 'jane@example.com', contactPhone: '(555) 555-0100',
        fullName: 'Sam Doe', age: '27', primarySubstances: 'Alcohol',
        // Already signed on an earlier pass, then came back to correct something.
        familySignature: 'Jane Doe',
      },
    })]);
    await page.goto(`${origin}/assessment`);
    await page.getByText('Section 3 of 14').waitFor();
    await page.locator('#ageFirstUsed').fill('15');
    await page.locator('#ageFirstUsed').press('Enter');
    await page.waitForTimeout(1200);
    assert.equal(calls.filter((call) => call.name === 'submit-assessment').length, 0, 'Enter must not submit the intake');
    assert.equal(await page.getByText('Section 14 of 14').count(), 0, 'Enter must not jump to the last section');
    assert.ok(await page.getByText(/Section [34] of 14/).count() > 0);
    await context.close();
    console.log('PASS assessment: pressing Enter mid-form does not submit or skip ahead');
  }

  // --- 3. Assessment: the Medicaid checkbox reaches Matt. ---
  {
    const { context, page, calls } = await open();
    await page.goto(`${origin}/robots.txt`);
    await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [DRAFT_KEY, JSON.stringify({
      savedAt: Date.now(),
      currentSection: 14,
      formData: {
        contactName: 'Jane Doe', contactRelationship: 'parent', contactEmail: 'jane@example.com', contactPhone: '(555) 555-0100',
        fullName: 'Sam Doe', age: '27', primarySubstances: 'Alcohol', stateMedicaid: 'yes', familySignature: 'Jane Doe',
      },
    })]);
    await page.goto(`${origin}/assessment`);
    await page.getByText('Section 14 of 14').waitFor();
    await page.getByRole('button', { name: 'Submit Assessment' }).click();
    await page.getByRole('heading', { name: 'Thank you — your assessment was received' }).waitFor();
    const sent = calls.find((call) => call.name === 'submit-assessment')?.body;
    assert.ok(sent, 'the assessment was submitted');
    assert.match(String(sent.insurance_information), /State Medicaid: yes/);
    await context.close();
    console.log('PASS assessment: the State Medicaid answer is included in what is sent');
  }

  // --- 4. Booking page: "Select this option" opens the calendar on that session type. ---
  {
    const { context, page, pageErrors } = await open();
    await page.goto(`${origin}/book`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    const links = page.getByRole('link', { name: 'Select this option' });
    assert.equal(await links.count(), 3);
    assert.match(await links.nth(1).getAttribute('href'), /\?type=crisis-coaching#booking$/);
    assert.match(await links.nth(2).getAttribute('href'), /\?type=readiness-intensive#booking$/);
    await links.nth(1).click();
    await page.locator('#booking').getByText(/Crisis Coaching/i).first().waitFor();
    assert.deepEqual(pageErrors, []);
    await context.close();
    console.log('PASS booking page: each option button selects its own session type');
  }

  // --- 5. Service areas: the "skip to main content" link has somewhere to go. ---
  {
    const { context, page } = await open();
    await page.goto(`${origin}/service-areas`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    assert.equal(await page.locator('#main-content').count(), 1);
    assert.equal(await page.locator('main#service-areas-content #main-content').count(), 1);
    await context.close();
    console.log('PASS service areas: skip link target exists');
  }
} finally {
  await browser.close();
}
