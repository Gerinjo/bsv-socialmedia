import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from 'cheerio';
import { bsvEmailDocument, standardizeClubEmail } from '../src/club-email.mjs';
import { SUITE_BRAND_PALETTES } from '../src/suite-brand.mjs';
import { BRAND_THEME_VERSIONS } from '../src/brand-theme-versions.mjs';
import { applyEmailBrand, brandClubEmail, createEmailBrandLoader, rememberEmailBrand } from '../src/club-email-brand.mjs';
import { unsubscribeConfirmationEmail } from '../src/newsletter-unsubscribe.mjs';

const settings = (theme_key, palette) => ({
  theme_key, color_scheme: SUITE_BRAND_PALETTES.find(p => p.key === palette).colors,
});
const winter = settings('winter', 'bsv_white');
const summer = settings('summer', 'summer_festival');
const button = '<tr><td style="background:#f4d638;"><a style="color:#092f20;" href="https://example.test/confirm#f4d638">Bestätigen</a></td></tr>';
const message = {
  to: 'recipient@example.invalid', reply_to: 'club@example.invalid', subject: 'Bestätigung',
  text: 'Sonderzeichen < > & #f4d638', attachments: [{ filename: 'test.pdf', content: 'TEST' }],
  html: bsvEmailDocument({ title: 'Hallo & willkommen', bodyRows: button }),
};

test('white winter mail uses the newsletter light overlay, readable buttons and untouched links', () => {
  const result = applyEmailBrand(message, winter);
  const $ = load(result.html);
  assert.equal($('h1').text(), 'Hallo & willkommen');
  assert.equal($('.newsletter-light-header > table').attr('background'), 'https://suite.bsvnordstern.de/brand/headers/light-v2.png');
  assert.match($('style').text(), /prefers-color-scheme: dark/);
  assert.equal($('img[src$="/winter-v1.png"]').length, 1);
  assert.doesNotMatch(result.html, /email-header-organic|summer-v/);
  const link = $('a[href$="#f4d638"]');
  assert.equal(link.attr('style'), 'color:#ffffff;');
  assert.equal(link.parent().attr('style'), 'background:#164f32;');
  assert.deepEqual({ ...result, html: message.html }, message);
  assert.deepEqual(applyEmailBrand(result, summer), result);
  for (const mail of [unsubscribeConfirmationEmail(), standardizeClubEmail({ subject: 'Kasse', text: 'Überweisung' })]) {
    assert.match(applyEmailBrand(mail, winter).html, /data-bsv-email-theme="winter"/);
  }
});

test('motif and palette can be selected independently, including custom colors and the CSD ribbon', () => {
  for (const [theme, version] of Object.entries(BRAND_THEME_VERSIONS)) {
    const design = settings(theme, 'pride');
    const { html } = applyEmailBrand(message, design);
    assert.equal(html.includes('/brand/themes/' + theme + '-v' + version + '.png'), theme !== 'football');
    assert.equal(html.includes('christmas-v1.png'), theme === 'christmas');
    assert.equal(html.includes('KI-generierte Illustration'), theme === 'girls_day');
    assert.match(html, /data-brand-ribbon/);
    assert.ok(html.includes('background:' + design.color_scheme.background));
  }
  const custom = { ...summer, color_scheme: { ...summer.color_scheme, accent: '#654321' } };
  assert.match(applyEmailBrand(message, custom).html, /background:#654321/);
  for (const value of [null, { ...winter, theme_key: '../invalid' }, { ...custom, color_scheme: { ...custom.color_scheme, ink: '#123456;content:x' } }]) {
    assert.equal(applyEmailBrand(message, value), message);
  }
});

test('new mail reads current settings, concurrent reads coalesce and feed failure is bounded', async () => {
  let now = 0, calls = 0;
  const replies = [winter, summer, null, null];
  const read = createEmailBrandLoader({ clock: () => now, fetcher: async (url, opts) => {
    assert.equal(url, 'https://suite.bsvnordstern.de/suite-brand.json');
    assert.deepEqual(opts.headers, { Accept: 'application/json' });
    const next = replies[calls++];
    if (!next) throw Error('offline');
    return Response.json(next);
  } });
  assert.deepEqual(await Promise.all([read(),read()]), [winter,winter]);
  assert.deepEqual(await read(), summer);
  assert.deepEqual(await read(), summer);
  now += 86400001;
  assert.equal(await read(), null);
});

test('retry with a new theme uses the originally stored public settings, without storing mail data', async () => {
  const snapshots = new Map();
  const freezeBrand = (key, brand) => rememberEmailBrand(key, brand, {
    getEnv: name => name === 'SUPABASE_URL' ? 'https://example.invalid' : 'stub',
    fetcher: async (url, options) => {
      assert.equal(url, 'https://example.invalid/rest/v1/rpc/email_brand_snapshot');
      const { snapshot_key, candidate } = JSON.parse(options.body);
      assert.match(snapshot_key, /^[a-f0-9]{64}$/);
      assert.doesNotMatch(options.body, /recipient|subject|private|@|attachment/);
      if (!snapshots.has(snapshot_key)) snapshots.set(snapshot_key, candidate);
      return Response.json(snapshots.get(snapshot_key));
    },
  });
  const send = (brand, idempotencyKey) => brandClubEmail(message, {
    loadBrand: async () => ({ ...brand, recipient: 'private' }), freezeBrand, idempotencyKey,
  });
  const first = await send(winter, 'private-1');
  assert.deepEqual(await send(summer, 'private-1'), first);
  assert.match((await send(summer, 'private-2')).html, /summer-v2.png/);
  assert.equal(snapshots.size, 2);
});
