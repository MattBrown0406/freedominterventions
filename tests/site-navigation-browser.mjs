// What families rely on to get around and get in touch:
//   - the top menu fits on every screen width, and the open phone menu can be scrolled,
//   - WhatsApp links carry the country code,
//   - the Family Squares popup never interrupts a booking,
//   - articles show formatted text, the current phone number and working links.
// Every outside request is intercepted, so nothing real is submitted.
//
//   npm run build && npm run preview -- --host 127.0.0.1 --port 4377
//   ORIGIN=http://127.0.0.1:4377 node tests/site-navigation-browser.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const origin = process.env.ORIGIN || 'http://127.0.0.1:4377';
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox'] });
const article = {
  id: '1', slug: 'sample-article', title: 'Sample article', excerpt: 'An excerpt.', category: 'Family Support',
  published: true, published_at: '2026-06-01T12:00:00Z', created_at: '2026-06-01T12:00:00Z', updated_at: '2026-06-01T12:00:00Z', image_url: null,
  content: `# Sample article\n\nIntro that doesn''t break.\n\n## Why it works\n\n- **First point.** Detail\n- Second point\n\nSee [the guide](/blog/what-is-an-intervention) or call **${['541', '838', '6009'].join('-')}**.`,
};
const open = async (options = {}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname.endsWith('/rest/v1/blog_posts')) {
      const single = url.searchParams.get('slug')?.startsWith('eq.');
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(single ? article : []) });
    }
    if (url.pathname.endsWith('/functions/v1/square-booking')) return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ slots: ['10:00', '14:00'] }) });
    return route.abort();
  });
  return { context, page };
};

try {
  { // Top menu: one line, nothing cut off or off-screen.
    const { context, page } = await open();
    for (const path of ['/contact', '/']) {
      for (const width of [320, 390, 768, 1024, 1279, 1280, 1366, 1440, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(origin + path);
        await page.locator('nav a[href="/"]').first().waitFor();
        const result = await page.evaluate(() => {
          const row = document.querySelector('nav .container').firstElementChild;
          const shown = [...row.querySelectorAll('a, button')].filter((el) => el.offsetWidth && !el.closest('[role=menu]'));
          const title = row.querySelector('a[href="/"] span');
          return {
            right: Math.max(...shown.map((el) => el.getBoundingClientRect().right)),
            wrapped: shown.filter((el) => !el.querySelector('svg, img') && el.getBoundingClientRect().height > 34).map((el) => el.textContent.trim()),
            titleCut: title.scrollWidth > title.clientWidth + 1,
          };
        });
        assert.ok(result.right <= width, `${path} at ${width}px: the menu runs off the screen`);
        assert.deepEqual(result.wrapped, [], `${path} at ${width}px: menu items wrap`);
        if (width >= 390) assert.equal(result.titleCut, false, `${path} at ${width}px: the business name is cut off`);
      }
    }
    await context.close();
  }

  { // Phone menu with a section open: the last item can be reached.
    const { context, page } = await open({ viewport: { width: 375, height: 640 } });
    await page.goto(`${origin}/contact`);
    await page.getByRole('button', { name: 'Toggle menu' }).click();
    await page.locator('nav').getByRole('button', { name: 'Services' }).last().click();
    const last = page.locator('nav').getByText('Sober Helpline is separate and free.').first();
    await last.scrollIntoViewIfNeeded();
    const reachable = await last.evaluate((el) => {
      const box = [...el.getClientRects()].at(-1); // the link wraps onto a second line
      return document.elementFromPoint(box.left + 4, box.top + box.height / 2) === el;
    });
    assert.ok(reachable, 'the end of the phone menu cannot be reached');
    await context.close();
  }

  { // WhatsApp needs the full international number.
    const { context, page } = await open({ viewport: { width: 390, height: 800 } });
    for (const path of ['/contact', '/book', '/es']) {
      await page.goto(origin + path);
      await page.locator('a[href*="wa.me"]').first().waitFor({ state: 'attached' });
      for (const href of await page.locator('a[href*="wa.me"]').evaluateAll((links) => links.map((a) => a.href))) {
        assert.match(href, /^https:\/\/wa\.me\/1\d{10}$/, `${path}: ${href}`);
      }
    }
    await context.close();
  }

  { // Saturday, desktop: the popup waits while someone is booking, and still appears otherwise.
    const popup = (page) => page.getByRole('dialog', { name: 'Join The Family Squares' });
    const visit = async (path) => {
      const opened = await open();
      await opened.page.clock.install({ time: new Date('2027-01-09T18:00:00Z') });
      await opened.page.goto(origin + path);
      await opened.page.locator('#booking').waitFor();
      return opened;
    };
    const idle = await visit('/');
    await idle.page.clock.runFor(32000);
    await popup(idle.page).waitFor({ timeout: 5000 });
    await idle.context.close();

    const booking = await visit('/?type=consultation#booking');
    await booking.page.getByText('Select a Date').waitFor();
    await booking.page.clock.runFor(40000);
    assert.equal(await popup(booking.page).count(), 0, 'the popup interrupted a booking');
    await booking.context.close();
  }

  { // Article text.
    const { context, page } = await open();
    await page.goto(`${origin}/blog/sample-article`);
    const body = page.locator('.article-body');
    await body.getByText('Intro that').waitFor();
    const text = await body.innerText();
    assert.doesNotMatch(text, /\*\*|\]\(|##|''/);
    assert.equal(await page.locator('h1').count(), 1);
    assert.equal(await body.locator('ul > li').count(), 2);
    assert.equal(await body.locator('ul').evaluate((ul) => getComputedStyle(ul).listStyleType), 'disc');
    assert.equal(await body.locator('a[href="tel:+14582988000"]').innerText(), '458-298-8000');
    assert.equal(await body.getByRole('link', { name: 'the guide' }).getAttribute('href'), '/blog/types-of-interventions-for-addiction');
    await context.close();
  }

  { // Matt's note: shown partway through a chosen article, and every action is counted as "article_note".
    const { context, page } = await open();
    const slug = 'how-to-choose-a-professional-interventionist';
    const events = [];
    await page.route('**/rest/v1/blog_posts*', (route) => route.fulfill({
      status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json',
      body: JSON.stringify(new URL(route.request().url()).searchParams.get('slug')?.startsWith('eq.')
        ? { ...article, slug, content: 'Intro\n\n## First\n\nText\n\n## Red Flags to Watch For\n\nMore' } : []),
    }));
    await page.route('**/functions/v1/track-freedom-event', (route) => {
      if (route.request().method() === 'POST') events.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: '{}' });
    });
    await page.goto(`${origin}/blog/${slug}`);
    const note = page.getByRole('complementary', { name: 'A note from Matt Brown' });
    await page.locator('.article-body').getByText('More', { exact: true }).waitFor(); // the live copy, not the prebuilt one
    assert.equal(await note.count(), 1);
    assert.ok(await note.evaluate((el) => /^Red Flags/.test(el.nextElementSibling.textContent) && /Text$/.test(el.previousElementSibling.textContent.trim())));
    await page.evaluate(() => document.addEventListener('click', (e) => { if (e.target.closest('a[href^="tel:"], a[href*="wa.me"]')) e.preventDefault(); }, true));
    await note.locator('a[href="tel:+14582988000"]').click();
    await note.locator('a[href="https://wa.me/15038362136"]').click();
    await note.getByRole('link', { name: 'Book a free 15-minute call' }).click();
    await page.locator('#booking').waitFor();
    await page.waitForTimeout(500);
    for (const name of ['phone_call_click', 'whatsapp_click', 'cta_free_consult_click']) {
      const event = events.find((e) => e.event_name === name && e.metadata?.location === 'article_note');
      assert.ok(event, `${name} from the note was not counted`);
      assert.equal(event.metadata.page_path, `/blog/${slug}`, name);
    }
    await page.unroute('**/rest/v1/blog_posts*');
    await page.goto(`${origin}/blog/sample-article`);
    await page.locator('.article-body').waitFor();
    assert.equal(await note.count(), 0, 'other articles must not show a note');
    await context.close();
  }
  console.log('Navigation, WhatsApp, popup and article checks passed.');
} finally {
  await browser.close();
}
