// Insurance card photos on the family assessment (section 2), as a family meets them:
// pick a photo or PDF for the front and back of the card, see it accepted, and have the
// stored file paths travel with the submitted assessment so the admin view can open them.
// Every outside request is intercepted, so nothing real is uploaded, submitted or emailed.
//
//   npm run build:client && npm run preview -- --host 127.0.0.1 --port 4377
//   ORIGIN=http://127.0.0.1:4377 node tests/insurance-card-upload-browser.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const origin = process.env.ORIGIN || 'http://127.0.0.1:4377';
const DRAFT_KEY = 'fi_assessment_draft_v1';
const MB = 1024 * 1024;

const savedDraft = (currentSection) => JSON.stringify({
  savedAt: Date.now(),
  currentSection,
  formData: {
    contactName: 'Jane Doe',
    contactRelationship: 'parent',
    contactEmail: 'jane@example.com',
    contactPhone: '(555) 555-0100',
    fullName: 'Sam Doe',
    age: '27',
    primarySubstances: 'Alcohol',
  },
});

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const signRequests = [];
  const uploads = [];
  const submissions = [];
  let failNextSign = false;
  let failNextUpload = false;
  let rateLimitNextSign = false;

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    const json = (body, status = 200) => route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      body: JSON.stringify(body),
    });
    if (request.method() === 'OPTIONS') return json({});
    if (url.pathname.endsWith('/functions/v1/insurance-card-upload-url')) {
      const body = request.postDataJSON();
      signRequests.push(body);
      if (rateLimitNextSign) {
        rateLimitNextSign = false;
        return json({ error: 'Too many uploads. Please try again later.' }, 429);
      }
      if (failNextSign) {
        failNextSign = false;
        return json({ error: 'Could not prepare upload' }, 500);
      }
      // Same shape the real function returns: a server-chosen path and a one-time token.
      return json({ path: `uploads/test-${signRequests.length}-${body.side}.${body.ext}`, token: `token-${signRequests.length}` });
    }
    if (url.pathname.includes('/storage/v1/object/upload/sign/insurance-cards/')) {
      const path = decodeURIComponent(url.pathname.split('/insurance-cards/')[1]);
      const buffer = request.postDataBuffer();
      uploads.push({ method: request.method(), path, token: url.searchParams.get('token'), bytes: buffer ? buffer.length : 0, body: buffer ? buffer.toString('latin1') : '' });
      if (failNextUpload) {
        failNextUpload = false;
        return json({ statusCode: '500', error: 'Internal', message: 'storage unavailable' }, 500);
      }
      return json({ Key: `insurance-cards/${path}` });
    }
    if (url.pathname.endsWith('/functions/v1/submit-assessment')) {
      submissions.push(request.postDataJSON());
      return json({ success: true, id: 'synthetic' });
    }
    if (url.pathname.includes('/functions/v1/')) return json({ success: true });
    return route.abort();
  });

  await page.goto(`${origin}/robots.txt`);
  await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [DRAFT_KEY, savedDraft(2)]);
  await page.goto(`${origin}/assessment`);
  await page.getByText('Section 2 of 14').waitFor();
  await page.getByRole('heading', { name: 'Health Insurance Card (Optional)' }).waitFor();

  const fileInputs = page.locator('input[type="file"]');
  assert.equal(await fileInputs.count(), 2, 'one picker for the front and one for the back');
  const front = fileInputs.nth(0);
  const back = fileInputs.nth(1);
  const toast = (text) => page.getByText(text, { exact: false }).first().waitFor();

  // --- 1. Files that are not a photo or PDF are turned away before anything is sent. ---
  await front.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await toast('Please upload a JPG, PNG, WebP, or PDF file.');
  assert.equal(signRequests.length, 0);
  assert.equal(uploads.length, 0);
  console.log('PASS insurance card: a file that is not a photo or PDF is refused with a clear message');

  // --- 2. A PDF over 10MB is refused; nothing is uploaded. ---
  await front.setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(11 * MB, 1) });
  await toast('That file is larger than 10MB.');
  assert.equal(signRequests.length, 0);
  console.log('PASS insurance card: an oversized PDF is refused with a clear message');

  // --- 3. If the upload cannot start, the family is told and can simply try again. ---
  failNextSign = true;
  await front.setInputFiles({ name: 'front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('small-front-photo') });
  await toast('We could not start the upload.');
  assert.equal(uploads.length, 0);
  await page.getByRole('button', { name: 'Upload front of card' }).waitFor();

  rateLimitNextSign = true;
  await front.setInputFiles({ name: 'front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('small-front-photo') });
  await toast('Too many uploads in a short time.');
  await page.getByRole('button', { name: 'Upload front of card' }).waitFor();

  // --- 4. If the file transfer fails, the same: a clear message and the button comes back. ---
  failNextUpload = true;
  await front.setInputFiles({ name: 'front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('small-front-photo') });
  await toast('The upload did not go through.');
  assert.equal(await page.getByText('Front uploaded', { exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Upload front of card' }).waitFor();
  console.log('PASS insurance card: a failed upload explains itself and can be retried');

  // --- 5. An ordinary phone photo uploads, even with an unusual file name. ---
  const uploadsBefore = uploads.length;
  await front.setInputFiles({ name: 'IMG_0042.jfif', mimeType: 'image/jpeg', buffer: Buffer.from('small-front-photo') });
  await page.getByText('Front uploaded', { exact: true }).waitFor();
  assert.deepEqual(signRequests.at(-1), { side: 'front', ext: 'jpg' });
  assert.equal(uploads.length, uploadsBefore + 1);
  const frontUpload = uploads.at(-1);
  assert.equal(frontUpload.method, 'PUT');
  assert.match(frontUpload.path, /^uploads\/test-\d+-front\.jpg$/);
  assert.equal(frontUpload.token, `token-${signRequests.length}`);
  assert.ok(frontUpload.body.includes('small-front-photo'), 'the photo itself is what gets sent');
  console.log('PASS insurance card: a phone photo uploads to the path the server chose');

  // --- 6. A very large camera photo (over the 10MB limit) is scaled down and accepted. ---
  const original = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 4200;
    canvas.height = 3100;
    const ctx = canvas.getContext('2d');
    const strip = ctx.createImageData(canvas.width, 100);
    for (let y = 0; y < canvas.height; y += 100) {
      for (let i = 0; i < strip.data.length; i += 4) {
        strip.data[i] = Math.random() * 255;
        strip.data[i + 1] = Math.random() * 255;
        strip.data[i + 2] = Math.random() * 255;
        strip.data[i + 3] = 255;
      }
      ctx.putImageData(strip, 0, y);
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 1));
    const file = new File([blob], 'back-of-card.jpg', { type: 'image/jpeg' });
    const input = document.querySelectorAll('input[type="file"]')[1];
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return file.size;
  });
  assert.ok(original > 10 * MB, `the test photo must be over the limit (was ${original} bytes)`);
  await page.getByText('Back uploaded', { exact: true }).waitFor({ timeout: 60000 });
  assert.deepEqual(signRequests.at(-1), { side: 'back', ext: 'jpg' });
  const backUpload = uploads.at(-1);
  assert.match(backUpload.path, /-back\.jpg$/);
  assert.ok(backUpload.bytes > 0 && backUpload.bytes < 10 * MB, `sent ${backUpload.bytes} bytes`);
  assert.ok(backUpload.bytes < original / 2, 'the photo was scaled down before sending');
  console.log(`PASS insurance card: a ${Math.round(original / MB)}MB camera photo is scaled down (${(backUpload.bytes / MB).toFixed(1)}MB sent) instead of refused`);

  // --- 7. A card can be removed and replaced with a PDF. ---
  await page.locator('div:has(> div > span:text-is("Back uploaded")) button').click();
  await page.getByRole('button', { name: 'Upload back of card' }).waitFor();
  await back.setInputFiles({ name: 'Card Back.PDF', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') });
  await page.getByText('Back uploaded', { exact: true }).waitFor();
  assert.deepEqual(signRequests.at(-1), { side: 'back', ext: 'pdf' });
  const pdfPath = uploads.at(-1).path;
  assert.match(pdfPath, /-back\.pdf$/);
  console.log('PASS insurance card: a card can be removed and replaced, and a PDF is accepted');

  // --- 8. The uploads survive leaving and coming back, and are sent with the assessment. ---
  await page.waitForFunction(([key, path]) => (window.localStorage.getItem(key) || '').includes(path), [DRAFT_KEY, pdfPath]);
  await page.evaluate((key) => {
    const draft = JSON.parse(window.localStorage.getItem(key));
    draft.currentSection = 14;
    window.localStorage.setItem(key, JSON.stringify(draft));
  }, DRAFT_KEY);
  await page.reload();
  await page.getByText('Section 14 of 14').waitFor();
  await page.locator('#familySignature').fill('Jane Doe');
  await page.getByRole('button', { name: 'Submit Assessment' }).click();
  await page.getByRole('heading', { name: 'Thank you — your assessment was received' }).waitFor();
  assert.equal(submissions.length, 1);
  assert.equal(submissions[0].insurance_card_front_url, frontUpload.path);
  assert.equal(submissions[0].insurance_card_back_url, pdfPath);
  console.log('PASS insurance card: both uploaded files are attached to the submitted assessment');

  await context.close();
} finally {
  await browser.close();
}
