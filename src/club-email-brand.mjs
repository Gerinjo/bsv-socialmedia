// Shared by Suite and homepage. The public design feed never receives mail data.
import { BRAND_THEME_VERSIONS } from './brand-theme-versions.mjs';
import { BSV_CHRISTMAS_HEADER, BSV_LIGHT_HEADER, adaptLightEmailHeader } from './christmas-header.mjs';
import { BSV_EMAIL_HEADER } from './club-email.mjs';
import { suiteBrandColors, suiteBrandPalette, suiteBrandRibbon, suiteBrandTextOn } from './suite-brand.mjs';

const feed = 'https://suite.bsvnordstern.de/suite-brand.json';
const headerStart = '<tr data-bsv-email-header>';
const headerEnd = '<!--[if gte mso 9]></v:textbox></v:rect><![endif]--></td></tr>';

export function emailBrand(value) {
  const key = value?.theme_key;
  if (typeof key !== 'string' || !Object.hasOwn(BRAND_THEME_VERSIONS, key)) return null;
  try {
    return { theme_key: key, color_scheme: suiteBrandColors(value.color_scheme) };
  } catch { return null; }
}

export function createEmailBrandLoader({ fetcher = fetch, clock = Date.now } = {}) {
  let latest, loadedAt, pending;
  async function refresh() {
    try {
      const response = await fetcher(feed, {
        headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(2000),
      });
      const brand = response.ok && emailBrand(await response.json());
      if (brand) {
        latest = brand;
        loadedAt = clock();
        return brand;
      }
    } catch { /* Optional styling must never block a registration or an alert. */ }
    return latest && clock() - loadedAt < 86400000 ? latest : null;
  }
  // Share an in-flight read (e.g. the two Torwarttage mails), never pin a theme
  // for the lifetime of a warm worker. The Suite feed sets its own cache limit.
  return () => pending ??= refresh().finally(() => { pending = null; });
}

export const loadEmailBrand = createEmailBrandLoader();

// Keep retries byte-stable even on a different worker after a design change.
// Only a digest of the send key and validated public settings go to storage.
export async function rememberEmailBrand(key, brand, {
  getEnv = name => globalThis.Deno?.env.get(name), fetcher = fetch,
} = {}) {
  const origin = getEnv('SUPABASE_URL'), secret = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!origin || !secret) throw Error('Missing email brand storage');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('bsv-email-brand/v1/' + key));
  const snapshot_key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const response = await fetcher(origin + '/rest/v1/rpc/email_brand_snapshot', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(2500),
    headers: { apikey: secret, Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ snapshot_key, candidate: emailBrand(brand) }),
  });
  if (!response.ok) throw Error('Email brand snapshot unavailable');
  return emailBrand(await response.json());
}

export async function brandClubEmail(message, {
  idempotencyKey, loadBrand = loadEmailBrand, freezeBrand = rememberEmailBrand,
} = {}) {
  let settings = null;
  try { settings = await loadBrand(); } catch { /* try a previous snapshot */ }
  if (idempotencyKey) {
    try { settings = await freezeBrand(idempotencyKey, settings); }
    catch { console.warn('club_email_brand_snapshot_unavailable'); }
  }
  return applyEmailBrand(message, settings);
}

// Only rewrite presentation attributes of our own mail card. In particular,
// never substitute in user text, token URLs, sponsors' images or attachments.
function paletteHtml(html, c) {
  const surfaces = {
    '#092f20': c.background, '#164f32': c.panel, '#17613a': c.panel,
    '#91c82f': c.primary, '#f4d638': c.accent, '#ffffff': '#ffffff', white: '#ffffff',
    '#f4f1e8': c.surface, '#eef2ee': c.surface, '#edf0e9': c.surface, '#f8faf8': c.surface,
    '#f4f6f3': c.surface, '#f3f6f3': c.surface, '#edf7ef': c.surface,
  };
  const ink = {
    '#164f32': c.panel, '#17613a': c.panel, '#092f20': c.ink, '#17251b': c.ink,
    '#183024': c.ink, '#173b29': c.panel, '#193c2c': c.ink, '#3f5146': c.ink,
    '#526357': c.ink, '#52665a': c.ink, '#687b6e': c.ink, '#f4d638': c.accent,
    '#d3dfd7': c.muted, '#d7e5dc': c.muted, white: '#ffffff', '#ffffff': '#ffffff',
  };
  const border = { '#164f32': c.panel, '#f4d638': c.accent, '#dde5de': c.muted, '#d4ddd6': c.muted };
  const stack = [];
  const rgb = [1,3,5].map(i => parseInt(c.background.slice(i,i+2),16)).join(',');
  // A button link often takes its background from the enclosing table cell.
  return html.replace(/<\/?(?:body|table|tr|th|td|div|p|a|strong|span|h[1-6])\b[^>]*>/gi, tag => {
    if (tag.startsWith('</')) { stack.pop(); return tag; }
    const style = tag.match(/\sstyle="([^"]*)"/i)?.[1] || '';
    const bg = (style.match(/(?:^|;)\s*background(?:-color)?\s*:\s*(#[\da-f]{6}|white)\b/i)?.[1]
      || tag.match(/\sbgcolor="(#[\da-f]{6})"/i)?.[1])?.toLowerCase();
    const surface = surfaces[bg] ?? bg ?? stack.at(-1) ?? '#ffffff';
    stack.push(surface);
    return tag.replace(/\sbgcolor="(#[\da-f]{6})"/gi, (attr, hex) =>
      surfaces[hex.toLowerCase()] ? ' bgcolor="' + surfaces[hex.toLowerCase()] + '"' : attr
    ).replace(/\sstyle="([^"]*)"/gi, (_, css) => {
      const styled = css.replace(/((?:^|;)\s*([\w-]+)\s*:\s*)([^;]+)/g, (all, prefix, key, value) => {
        if (key === 'box-shadow') return prefix + value.replaceAll('rgba(9,47,32,', 'rgba(' + rgb + ',');
        if (!/^(color|background(?:-color)?|border(?:-\w+)*)$/.test(key)) return all;
        return prefix + value.replace(/#[\da-f]{6}\b|\bwhite\b/gi, match => {
          const color = match.toLowerCase();
          if (key === 'color') return ink[color] ? suiteBrandTextOn(surface, ink[color]) : match;
          return (key.startsWith('border') ? border : surfaces)[color] ?? match;
        });
      });
      return ' style="' + styled + '"';
    });
  });
}

function themeHeader(html, colors) {
  const map = Object.fromEntries(['background','ink','muted','accent'].map(key => [BSV_EMAIL_HEADER[key], colors[key]]));
  return html.replace(/(?:style|bgcolor|color)="[^"]*"/g, attr =>
    attr.replace(/#[\da-f]{6}/gi, hex => map[hex.toLowerCase()] ?? hex)
      .replace('background-position:center;', 'background-position:' + (colors.position || 'center') + ';')
  ).replaceAll(BSV_EMAIL_HEADER.image, colors.image);
}

export function applyEmailBrand(message, settings) {
  const brand = emailBrand(settings);
  const html = message.html;
  if (!brand || !html || html.includes('data-bsv-email-theme=') || !html.includes('data-bsv-email-standard="1"')) return message;
  const start = html.indexOf(headerStart);
  const end = html.indexOf(headerEnd, start);
  if (start < 0 || end < 0) return message;
  const { theme_key: key, color_scheme: colors } = brand;
  const light = suiteBrandPalette(colors)?.key === 'bsv_white';
  const header = light ? BSV_LIGHT_HEADER : key === 'christmas' ? BSV_CHRISTMAS_HEADER : BSV_EMAIL_HEADER;
  const ribbon = suiteBrandRibbon(colors);
  const stripe = ribbon.length ? `<tr data-brand-ribbon><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${ribbon.map(color => `<td bgcolor="${color}" height="8" style="height:8px;font-size:0;background-color:${color};">&nbsp;</td>`).join('')}</tr></table></td></tr>` : '';
  const caption = key === 'girls_day' ? '<br>Girls’ Day · KI-generierte Illustration · fiktive Fußballerinnen' : '';
  const art = key === 'football' ? '' : `<tr><td align="center" style="padding:14px;background:${colors.surface};color:${suiteBrandTextOn(colors.surface, colors.ink)};font-size:12px;"><img src="https://suite.bsvnordstern.de/brand/themes/${key}-v${BRAND_THEME_VERSIONS[key]}.png" alt="Saisonale BSV-Illustration" height="154" style="display:block;margin:auto;height:154px;max-width:100%;object-fit:contain;">${caption}</td></tr>`;
  const prefix = paletteHtml(html.slice(0, start), colors)
    .replace('data-bsv-email-standard="1"', `data-bsv-email-standard="1" data-bsv-email-theme="${key}"`);
  const body = paletteHtml(html.slice(end + headerEnd.length), colors);
  const result = prefix + stripe + themeHeader(html.slice(start, end + headerEnd.length), header) + art + body;
  return { ...message, html: light ? adaptLightEmailHeader(result) : result };
}
