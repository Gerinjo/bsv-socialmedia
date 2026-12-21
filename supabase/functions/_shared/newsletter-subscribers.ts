// Same Nordstern Post segment as website registration and the unsubscribe webhook.
export const NORDSTERN_SEGMENT_ID = '76a53fca-4c76-40a7-8c56-404806f88364';

// Use the very same account and segment for the membership lookup and broadcast.
export function newsletterDeliveryOptions() {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const broadcastKey = Deno.env.get('NEWSLETTER_RESEND_CONTACTS_API_KEY') || apiKey;
  const segmentId = Deno.env.get('NEWSLETTER_RESEND_SEGMENT_ID') || NORDSTERN_SEGMENT_ID;
  return {apiKey,broadcastKey,segmentId,
    subscribers:(checkAddresses:string[])=>newsletterSubscribers({apiKey:broadcastKey,segmentId,checkAddresses})};
}

export async function newsletterSubscribers({
  apiKey = Deno.env.get('NEWSLETTER_RESEND_CONTACTS_API_KEY') || Deno.env.get('RESEND_API_KEY'),
  segmentId = Deno.env.get('NEWSLETTER_RESEND_SEGMENT_ID') || NORDSTERN_SEGMENT_ID,
  fetcher = fetch,
  sleep = (ms:number) => new Promise(resolve=>setTimeout(resolve,ms)),
  checkAddresses = [] as string[],
} = {}) {
  const unavailable = () => new Error('Die Abonnentenzahl ist gerade nicht verfügbar.');
  if (!apiKey || !/^[a-f0-9-]{36}$/i.test(segmentId)) throw unavailable();
  const active = new Set<string>();
  const cursors = new Set<string>();
  const url = new URL(`https://api.resend.com/segments/${segmentId}/contacts?limit=100`);
  const signal = AbortSignal.timeout(24000);
  try {
    let retries = 0;
    while (true) {
      const response = await fetcher(url, {headers:{Authorization:`Bearer ${apiKey}`},signal,redirect:'error'});
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status !== 429 || ++retries > 2) throw unavailable();
        await sleep(Math.min(5000,Math.max(1000,Number(response.headers.get('retry-after'))*1000 || 1000)));
        continue;
      }
      const page = await response.json();
      if (!Array.isArray(page?.data) || typeof page.has_more!=='boolean') throw unavailable();
      for (const contact of page.data) {
        if (typeof contact?.unsubscribed!=='boolean') throw unavailable();
        if (contact.unsubscribed) continue;
        if (typeof contact.email!=='string' || !contact.email.trim()) throw unavailable();
        active.add(contact.email.trim().toLowerCase());
      }
      if (!page.has_more) break;
      const after = page.data.at(-1)?.id;
      if (typeof after!=='string' || !after || cursors.has(after)) throw unavailable();
      cursors.add(after);
      url.searchParams.set('after',after);
    }
    // Membership flags are private to the worker. The UI only receives the count.
    return {count:active.size,checkedAt:new Date().toISOString(),
      ...(checkAddresses.length ? {active:checkAddresses.map(address=>active.has(address.trim().toLowerCase()))} : {})};
  } catch {
    // Never return contact data, raw provider errors, or a partial count.
    throw unavailable();
  }
}
