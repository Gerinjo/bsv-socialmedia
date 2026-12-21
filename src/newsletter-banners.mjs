import { BSV_THEMES } from './brand-themes.mjs';
import { BRAND_THEME_VERSIONS } from './brand-theme-versions.mjs';

export const NEWSLETTER_BANNER_PRESETS = [
  {key:'mitglied', label:'Mitglied werden', title:'Dein Verein. Dein Nordstern.', copy:'Werde Teil des BSV Nordstern Radolfzell.', button:'Mitglied werden', url:'https://bsvnordstern.de/verein/mitglied-werden/', color:'accent', alt:'Vier Fußballerinnen und Fußballer im Teamkreis am See'},
  {key:'foerderverein', label:'Unterstützt den Förderverein', title:'Unterstützt den Förderverein', copy:'Helft mit, unsere Nachwuchsarbeit zu stärken.', button:'Fördermitglied werden', url:'https://bsvnordstern.de/foerderverein/mitglied-werden/', color:'panel', alt:'Eine Trainerin überreicht einer jungen Spielerin einen Fußball'},
  {key:'helfer', label:'Helferlisten für Veranstaltungen', title:'Helferlisten für Veranstaltungen', copy:'Finde deinen Einsatz beim nächsten BSV-Event.', button:'Zur Helferliste', url:'https://linktr.ee/bsvevents', color:'primary', alt:'Ehrenamtliche am Verpflegungsstand eines Fußballturniers'},
];
export const NEWSLETTER_BANNER_ART = [
  ...NEWSLETTER_BANNER_PRESETS.map(({key,label,alt})=>({key,label,alt,path:`/brand/banners/${key}-v1.jpg`})),
  ...BSV_THEMES.map(({key,label,description})=>({key,label,alt:description,path:`/brand/themes/${key}-v${BRAND_THEME_VERSIONS[key]}.png`,seasonal:true})),
];

export function newsletterBannerUrl(input) {
  const value = typeof input === 'string' ? input.trim() : '';
  if (value.length <= 2048 && /^(?:https?:\/\/[^/]|\/(?!\/))/i.test(value) && !/[\s\\<>"\u0000-\u001f\u007f]/.test(value)) {
    try {
      const url = new URL(value,'https://bsvnordstern.de');
      if (!url.username && !url.password && url.href.length <= 2048) return url.href;
    } catch { /* Report the same validation message for invalid host names. */ }
  }
  throw new Error('Bitte einen gültigen Link mit https://, http:// oder einen Pfad der BSV-Homepage eingeben.');
}

export function newsletterBannerSettings(issue, input) {
  if (!Array.isArray(input)) throw new Error('Bitte die Banner prüfen.');
  const ids = new Set();
  const id = key => {
    if (typeof key !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(key) || ids.has(key)) throw new Error('Ungültige oder doppelte Banner-ID.');
    ids.add(key);
    return key;
  };
  const clean = (value, label, max, optional=false) => {
    if (typeof value !== 'string' || (!optional && !value.trim()) || value.trim().length > max || /[\u0000-\u001f\u007f]/.test(value)) throw new Error(`Bitte ${label} mit bis zu ${max} Zeichen eingeben.`);
    return value.trim();
  };
  const settings = {...issue.newsletter_settings};
  const existing = new Map((settings.banners || []).flatMap(block=>block.items.map(item=>[item.id,item])));
  settings.banners = input.map(block=>{
    if (!Array.isArray(block?.items) || !block.items.length) throw new Error('Bitte mindestens einen Banner auswählen.');
    return {id:id(block.id),items:block.items.map(item=>{
      if (!['color','art','upload'].includes(item?.mode) || ![item.background,item.foreground].every(c=>typeof c==='string' && /^#[\da-f]{6}$/i.test(c))) throw new Error('Bitte Darstellung und Farben des Banners prüfen.');
      const result = {
        id:id(item.id), title:clean(item.title,'eine Überschrift',100), copy:clean(item.copy ?? '','einen Kurztext',240,true),
        button:clean(item.button,'eine Button-Beschriftung',55), url:newsletterBannerUrl(item.url),
        mode:item.mode, background:item.background, foreground:item.foreground,
      };
      if (item.mode==='art') {
        if (!NEWSLETTER_BANNER_ART.some(art=>art.key===item.motif)) throw new Error('Bitte ein KI-Motiv auswählen.');
        return {...result,motif:item.motif,ai:true};
      }
      if (item.mode==='upload') {
        const image = {alt:clean(item.alt,'eine Bildbeschreibung',140),ai:item.ai===true};
        if (typeof item.dataUrl === 'string' && item.dataUrl) return {...result,...image,dataUrl:item.dataUrl};
        const saved = existing.get(item.id);
        if (!saved?.photo_path) throw new Error('Bitte zuerst ein Bild für den Banner hochladen.');
        return {...result,...image,photo_path:saved.photo_path};
      }
      return result;
    })};
  });
  const keys = new Set(settings.banners.map(block=>'banner:'+block.id));
  for (const field of ['layoutOrder','layoutHidden']) {
    if (settings[field]) settings[field] = settings[field].filter(key=>!key.startsWith('banner:') || keys.has(key));
  }
  return settings;
}

// The same card is used in the editor, HTML mail and public reader. All text,
// including the action and the attribution, remains legible with images off.
export function renderNewsletterBanner(block, escape, {assetOrigin='https://suite.bsvnordstern.de', editing=false}={}) {
  const text = [];
  const cards = block.items.map(item=>{
    const art = item.mode==='art' && NEWSLETTER_BANNER_ART.find(a=>a.key===item.motif);
    const src = art ? assetOrigin+art.path : item.mode==='upload' ? item.photo_url || (editing && item.dataUrl) : '';
    const alt = art ? art.alt : item.alt;
    const ai = Boolean(art || (item.mode==='upload' && item.ai));
    const bg = item.background, fg = item.foreground;
    if (![bg,fg].every(c=>/^#[\da-f]{6}$/i.test(c))) throw new Error('Ungültige Bannerfarbe.');
    const url = editing ? '' : newsletterBannerUrl(item.url);
    const link = editing ? '' : `href="${escape(url)}" target="_blank" rel="noopener"`;
    const compact = block.items.length>1;
    const image = src && /^(?:https:\/\/|http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/brand\/|data:image\/(?:jpeg|png|webp);base64,|\/brand\/)/i.test(src)
      ? `<img src="${escape(src)}" alt="${escape(alt)}" width="${art?.seasonal ? 148 : compact ? 270 : 580}" style="display:block;margin:0 auto;width:${art?.seasonal ? '148px' : '100%'};max-width:100%;height:auto;border-radius:8px;" />` : '';
    text.push([item.title,item.copy,`${item.button}: ${url}`,ai?'KI-generiertes Bild':''].filter(Boolean).join('\n'));
    return `<td class="newsletter-banner-cell" valign="top" bgcolor="${bg}" style="background-color:${bg};color:${fg};border-radius:10px;overflow-wrap:anywhere;">
      <a ${link} style="display:block;text-decoration:none;color:${fg};font-family:Arial,Helvetica,sans-serif;">
        ${image}
        <span style="display:block;padding:${compact?'20px':'28px'};">
          ${ai?'<span style="display:block;margin-bottom:12px;font-size:12px;line-height:16px;">KI-generiertes Bild</span>':''}
          <span style="display:block;font-size:${compact?22:32}px;line-height:1.12;letter-spacing:-.6px;font-weight:800;">✦ ${escape(item.title)}</span>
          ${item.copy?`<span style="display:block;margin-top:12px;font-size:16px;line-height:23px;">${escape(item.copy)}</span>`:''}
          <span style="display:inline-block;margin-top:18px;border-radius:6px;padding:12px 15px;background-color:${fg};color:${bg};font-size:15px;line-height:20px;font-weight:bold;">${escape(item.button)} ↗</span>
        </span>
      </a>
    </td>`;
  });
  // Keep the last two rows balanced even for groups larger than three.
  const rows = [];
  while (cards.length) {
    const row = cards.splice(0,cards.length===4 ? 2 : 3);
    rows.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;table-layout:fixed;"><tr>${row.join('<td class="newsletter-banner-gap" width="12" style="width:12px;font-size:0;">&nbsp;</td>')}</tr></table>`);
  }
  return {html:`<!--newsletter-banner:start-->${rows.join('<div style="height:12px;"></div>')}<!--newsletter-banner:end-->`,text};
}
