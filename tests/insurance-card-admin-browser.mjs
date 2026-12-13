// The owner's side of the insurance card upload: on the admin dashboard, an assessment
// that arrived with a card photo and a card PDF shows the photo as a picture, the PDF as a
// document to open (not a broken picture), and says so plainly when a file cannot be opened.
// The sign-in, the assessment and the files are all synthetic; nothing real is contacted.
//
//   npm run build:client && npm run preview -- --host 127.0.0.1 --port 4377
//   ORIGIN=http://127.0.0.1:4377 node tests/insurance-card-admin-browser.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const origin = process.env.ORIGIN || 'http://127.0.0.1:4377';
const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const projectRef = env.match(/VITE_SUPABASE_URL="?https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
assert.ok(projectRef, 'the backend address is in .env');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const assessment = (overrides) => ({
  id: 'a-1',
  created_at: new Date().toISOString(),
  status: 'new',
  contact_name: 'Jane Doe',
  contact_email: 'jane@example.com',
  contact_phone: '(555) 555-0100',
  contact_relationship: 'parent',
  loved_one_name: 'Sam Doe',
  loved_one_age: 27,
  primary_substances: 'Alcohol',
  insurance_information: 'Provider: Example Health',
  ...overrides,
});

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] });
try {
  const openDashboard = async (row, { signFails = [] } = {}) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const signed = [];
    await page.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin) return route.continue();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
      if (request.method() === 'OPTIONS') return json({});
      if (url.pathname.endsWith('/functions/v1/admin-assessments')) {
        const action = request.postDataJSON()?.action;
        if (action === 'verify-admin') return json({ isAdmin: true });
        if (action === 'list') return json({ assessments: [row] });
        return json({});
      }
      if (url.pathname.includes('/storage/v1/object/sign/insurance-cards/')) {
        const path = decodeURIComponent(url.pathname.split('/insurance-cards/')[1]);
        if (request.method() === 'POST') {
          signed.push(path);
          if (signFails.includes(path)) return json({ statusCode: '404', error: 'not_found', message: 'Object not found' }, 400);
          return json({ signedURL: `/object/sign/insurance-cards/${path}?token=synthetic` });
        }
        if (path.endsWith('.pdf')) return route.fulfill({ status: 200, contentType: 'application/pdf', headers: cors, body: '%PDF-1.4 synthetic' });
        if (path.includes('unreadable')) return route.fulfill({ status: 200, contentType: 'image/jpeg', headers: cors, body: 'not really a picture' });
        return route.fulfill({ status: 200, contentType: 'image/png', headers: cors, body: PNG });
      }
      if (url.pathname.includes('/functions/v1/')) return json({});
      if (url.pathname.includes('/rest/v1/')) return json([]);
      return route.abort();
    });
    await page.goto(`${origin}/robots.txt`);
    await page.evaluate((key) => {
      const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'owner@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
      const b64 = (value) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
      const expiresAt = Math.floor(Date.now() / 1000) + 3600;
      const accessToken = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, role: 'authenticated', exp: expiresAt })}.synthetic`;
      window.localStorage.setItem(key, JSON.stringify({ access_token: accessToken, refresh_token: 'synthetic', token_type: 'bearer', expires_in: 3600, expires_at: expiresAt, user }));
    }, `sb-${projectRef}-auth-token`);
    await page.goto(`${origin}/admin`);
    await page.getByRole('button', { name: 'View Full Assessment' }).click();
    await page.getByText('Insurance Cards', { exact: true }).waitFor();
    return { context, page, signed };
  };

  // --- 1. A photo on the front and a PDF on the back. ---
  {
    const { context, page, signed } = await openDashboard(assessment({
      insurance_card_front_url: 'uploads/1111-front.jpg',
      insurance_card_back_url: 'uploads/1111-back.pdf',
    }));
    assert.deepEqual([...signed].sort(), ['uploads/1111-back.pdf', 'uploads/1111-front.jpg']);
    const photo = page.getByRole('img', { name: 'Insurance card: front of card' });
    await photo.waitFor();
    await page.waitForFunction(() => {
      const img = document.querySelector('img[alt="Insurance card: front of card"]');
      return img && img.complete && img.naturalWidth > 0;
    });
    assert.match(await photo.getAttribute('src'), /\/storage\/v1\/object\/sign\/insurance-cards\/uploads\/1111-front\.jpg\?token=synthetic$/);
    await page.getByRole('link', { name: 'View Full Size' }).waitFor();
    // The PDF is offered as a document, never as a (broken) picture.
    assert.equal(await page.getByRole('img', { name: 'Insurance card: back of card' }).count(), 0);
    const pdfTile = page.getByRole('link', { name: 'PDF document (click to open)' });
    await pdfTile.waitFor();
    assert.match(await pdfTile.getAttribute('href'), /uploads\/1111-back\.pdf\?token=synthetic$/);
    assert.equal(await pdfTile.getAttribute('target'), '_blank');
    await page.getByRole('link', { name: 'Open File' }).waitFor();
    await context.close();
    console.log('PASS admin: a card photo shows as a picture and a card PDF opens as a document');
  }

  // --- 2. A file the browser cannot show, and a file that cannot be opened at all. ---
  {
    const { context, page } = await openDashboard(assessment({
      insurance_card_front_url: 'uploads/2222-unreadable-front.jpg',
      insurance_card_back_url: 'uploads/2222-missing-back.jpg',
    }), { signFails: ['uploads/2222-missing-back.jpg'] });
    await page.getByRole('link', { name: 'Preview unavailable (click to open)' }).waitFor();
    await page.getByText('This file was uploaded but could not be opened.').waitFor();
    await context.close();
    console.log('PASS admin: a card that cannot be previewed or opened says so instead of showing nothing');
  }

  // --- 3. Older assessments stored a full web address; those still open. ---
  {
    const { context, page, signed } = await openDashboard(assessment({
      insurance_card_front_url: `https://${projectRef}.supabase.co/storage/v1/object/public/insurance-cards/uploads/3333-front.png`,
      insurance_card_back_url: null,
    }));
    assert.deepEqual(signed, ['uploads/3333-front.png']);
    await page.getByRole('img', { name: 'Insurance card: front of card' }).waitFor();
    assert.equal(await page.getByText('Back of Card').count(), 0);
    await context.close();
    console.log('PASS admin: an older assessment that stored a full address still opens its card');
  }
} finally {
  await browser.close();
}
