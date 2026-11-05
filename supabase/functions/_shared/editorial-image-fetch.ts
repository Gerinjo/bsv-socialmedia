// Follow only redirects within the club's known image inventories.
export function isEditorialImageSource(url: URL) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const website = url.hostname === 'gerinjo.github.io' && url.pathname.startsWith('/bsv-website/images/') ||
    ['bsvnordstern.de', 'www.bsvnordstern.de'].includes(url.hostname) && url.pathname.startsWith('/images/');
  const suitePortrait = ['suite.bsvnordstern.de', 'bsv-story-automatik.jerome-ernsberger.chatgpt.site'].includes(url.hostname) &&
    /^\/portraits\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,180}\.(?:png|jpe?g|webp)$/.test(url.pathname);
  return website || suitePortrait;
}

export async function fetchEditorialImage(source: URL, fetchImpl = fetch) {
  let url = source;
  const signal = AbortSignal.timeout(15000);
  const visited = new Set<string>();
  for (let redirects = 0; redirects <= 3; redirects++) {
    if (!isEditorialImageSource(url)) throw new Error('Das Bild muss aus dem Vereins-Bildbestand stammen.');
    if (visited.has(url.href)) throw new Error('Die Bildadresse enthält eine Weiterleitungsschleife.');
    visited.add(url.href);
    const response = await fetchImpl(url, { redirect: 'manual', signal });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!location) throw new Error('Die Bildweiterleitung enthält keine Zieladresse.');
    url = new URL(location, url);
  }
  throw new Error('Die Bildadresse enthält zu viele Weiterleitungen.');
}
