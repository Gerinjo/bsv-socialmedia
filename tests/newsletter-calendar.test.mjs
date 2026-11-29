import test from 'node:test';
import assert from 'node:assert/strict';
import {load} from 'cheerio';
import {parseNewsletterCalendar,loadNewsletterCalendar,NEWSLETTER_CALENDAR_URL} from '../src/newsletter-calendar.mjs';
import {editorialPublicSnapshot} from '../src/editorial-publication.mjs';

const page = (cards='',warning='') => `<main>${warning}<div class="calendar-content">${cards}</div></main>`;
const card = ({date='12.12.2026',time='Ganztägig',image=''}={}) => `<article data-calendar-event data-calendar-source="meetings"><time datetime="2026-12-11T23:00:00Z"><b>${date}</b></time><div class="event-copy"><p class="event-source">Meetings</p><p class="event-meta">${time} · ${date}</p><h3>Planung &amp; Verein</h3><p class="location">⌖ Clubheim</p><div class="description"><p>Gemeinsam planen.</p></div>${image}</div></article>`;

test('homepage calendar import retains displayed Berlin dates and omits absent images', () => {
  const calendar=parseNewsletterCalendar(page(card()),load);
  assert.equal(calendar.sourceUrl,NEWSLETTER_CALENDAR_URL);
  assert.equal(calendar.complete,true);
  assert.equal(calendar.events[0].date,'2026-12-12');
  assert.equal(calendar.events[0].time,'');
  assert.equal(calendar.events[0].title,'Planung & Verein');
  assert.equal(calendar.events[0].location,'Clubheim');
  assert.equal(calendar.events[0].description,'Gemeinsam planen.');
  assert.equal(calendar.events[0].source,'Meetings');
  assert.equal(calendar.events[0].image,undefined);
  assert.equal(parseNewsletterCalendar(page(card({time:'19:30 – 21:00 Uhr'})),load).events[0].time,'19:30');
});

test('calendar imports only event pictures and detects partial, empty, broken and unavailable calendars', () => {
  const parsed=parseNewsletterCalendar(page(card({image:'<img src="https://bsvnordstern.de/event.jpg" alt="Unser Termin">'}),'<p class="calendar-warning">Teilweise verfügbar</p>'),load);
  assert.equal(parsed.complete,false);
  assert.deepEqual(parsed.events[0].image,{photo_url:'https://bsvnordstern.de/event.jpg',alt:'Unser Termin'});
  assert.deepEqual(parseNewsletterCalendar(page('<div class="empty">Momentan sind keine kommenden Termine eingetragen.</div>'),load).events,[]);
  for (const html of ['<h1>Unavailable</h1>',page('<div class="empty">Die Kalender sind gerade nicht erreichbar.</div>'),page(card({date:'30.02.2026'}))]) {
    assert.throws(()=>parseNewsletterCalendar(html,load),/Kalender|Vereinstermin/i);
  }
});

test('calendar fetch uses the fixed homepage source, a timeout and no redirects; failures are not empty calendars', async () => {
  const calendar=await loadNewsletterCalendar({load,fetcher:async(url,options)=>{
    assert.equal(url,NEWSLETTER_CALENDAR_URL);
    assert.equal(options.redirect,'error');
    assert.ok(options.signal instanceof AbortSignal);
    return new Response(page(card()));
  }});
  assert.equal(calendar.events.length,1);
  await assert.rejects(loadNewsletterCalendar({load,fetcher:async()=>new Response('',{status:503})}),/nicht erreichbar/);
});

test('calendar snapshot stays independent of later issue edits', () => {
  const newsletter_calendar=parseNewsletterCalendar(page(card()),load);
  const snapshot=editorialPublicSnapshot({kind:'newsletter',newsletter_calendar},[]);
  newsletter_calendar.events[0].title='Spätere Änderung';
  assert.equal(snapshot.newsletter_calendar.events[0].title,'Planung & Verein');
});
