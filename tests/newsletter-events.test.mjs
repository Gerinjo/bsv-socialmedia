import {newsletterEventMatches} from '../admin-site/newsletter-events.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {load} from 'cheerio';
import {newsletterCalendarSnapshot,newsletterEventCategory,newsletterEventPlan,newsletterDefaults,normalizeNewsletterSettings,renderEditorialNewsletter,renderNewsletterReader} from '../src/newsletter.mjs';
import {normalizeEditorialEvent,editorialPublicSnapshot} from '../src/editorial-publication.mjs';
const template=await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8');

test('event categories follow the occasion rather than the feed, with an explicit editorial override',()=>{
  for (const [title,source,category] of [
    ['Mitgliederversammlung','Jugendevents','club'],['Jahreshauptversammlung','editorial','club'],
    ['Flohmarkt für Sportsachen','Jugendevents','flea'],['Kinderkleiderbörse','editorial','flea'],
    ['Bodensee Indoor Girls Cup 2027','Meetings','sport'],['Hallenbezirksmeisterschaft SBFV','Meetings','sport'],
  ]) assert.equal(newsletterEventCategory({title,source}),category);
  assert.equal(newsletterEventCategory({title:'Cup-Planung',category:'club'}),'club');
});

test('forecast covers exactly the chosen number of calendar weeks including ongoing events, independently of DST',()=>{
  const events=[
    {title:'Läuft schon',date:'2026-10-23',end_date:'2026-10-25'},
    {title:'Erster Tag',date:'2026-10-24'},{title:'Letzter Tag',date:'2026-11-20'},
    {title:'Erst in Woche fünf',date:'2026-11-21'},{title:'Zu spät',date:'2026-12-19'},
    {title:'Vergangen',date:'2026-10-22'},{title:'Ungültig',date:'2026-02-30'},
  ];
  const plan=newsletterEventPlan(events,'2026-10-24',{eventForecastWeeks:4,eventLimit:10});
  assert.equal(plan.until,'2026-11-20');
  assert.deepEqual(plan.events.map(event=>event.title),['Läuft schon','Erster Tag','Letzter Tag']);
  const eight=newsletterEventPlan(events,'2026-10-24',{eventForecastWeeks:8,eventLimit:10});
  assert.equal(eight.until,'2026-12-18');
  assert.ok(eight.events.some(event=>event.title==='Erst in Woche fünf'));
  assert.ok(!eight.events.some(event=>event.title==='Zu spät'));
});

test('Girls Cup days and source duplicates become one event with the selected picture and article link',()=>{
  const events=[
    {title:'Bodensee Indoor Girls Cup 2027 – E- und D-Juniorinnen',date:'2027-02-20',source:'Jugendevents',url:'https://bsvnordstern.de/verein/termine/'},
    {title:'Bodensee Indoor Girls Cup 2027 – C- und B-Juniorinnen',date:'2027-02-21',source:'Jugendevents'},
    {title:'Bodensee Indoor Girls Cup 2027 – E- und D-Juniorinnen',date:'2027-02-20',source:'editorial',url:'#artikel-cup',image:{photo_url:'https://bsvnordstern.de/cup.jpg'}},
    {title:'Training',date:'2027-02-22',category:'sport'},{title:'Training',date:'2027-02-23',category:'sport'},
  ];
  const original=structuredClone(events);
  const plan=newsletterEventPlan(events,'2027-02-01',{eventLimit:1});
  assert.equal(plan.events.length,1);
  assert.equal(plan.total,3);
  assert.equal(plan.events[0].title,'Bodensee Indoor Girls Cup 2027');
  assert.equal(plan.events[0].date,'2027-02-20');
  assert.equal(plan.events[0].end_date,'2027-02-21');
  assert.equal(plan.events[0].image.photo_url,'https://bsvnordstern.de/cup.jpg');
  assert.equal(plan.events[0].url,'#artikel-cup');
  assert.deepEqual(events,original);
});

test('the overall count takes the earliest events across categories, without merging recurring markets or separate venues',()=>{
  const events=[
    {title:'Fußballcup',date:'2027-02-04'},
    {title:'Flohmarkt',date:'2027-02-02',location:'Halle'},
    {title:'Flohmarkt',date:'2027-02-03',location:'Halle'},
    {title:'Vorstandssitzung',date:'2027-02-01'},
    {title:'Fußballcup',date:'2027-02-04',location:'Andere Stadt'},
  ];
  assert.deepEqual(newsletterEventPlan(events,'2027-02-01',{eventLimit:2}).events.map(event=>event.title),['Vorstandssitzung','Flohmarkt']);
  const separated=newsletterEventPlan([{title:'Cup',date:'2027-02-04',location:'Halle A'},{title:'Cup',date:'2027-02-04',location:'Halle B'}],'2027-02-01');
  assert.equal(separated.events.length,2);
  assert.equal(newsletterEventPlan([{title:'Hallencup – Konstanz',date:'2027-02-04'},{title:'Hallencup – Singen',date:'2027-02-05'}],'2027-02-01').events.length,2);
});

test('forecast and count defaults support old editions and reject invalid UI/API settings',()=>{
  const settings=newsletterDefaults({title:'Ausgabe'});
  assert.equal(normalizeNewsletterSettings(settings).eventForecastWeeks,4);
  assert.equal(normalizeNewsletterSettings(settings).eventLimit,null);
  assert.equal(normalizeNewsletterSettings(settings).eventForecastEnabled,true);
  assert.deepEqual(normalizeNewsletterSettings(settings).selectedEventIds,[]);
  assert.equal(normalizeNewsletterSettings({...settings,eventForecastWeeks:26,eventLimit:18}).eventLimit,18);
  for (const field of ['eventForecastWeeks','eventLimit']) {
    for (const value of [0,-1,1.5,'4',NaN,Infinity]) assert.throws(()=>normalizeNewsletterSettings({...settings,[field]:value}));
  }
  assert.equal(normalizeNewsletterSettings({...settings,eventForecastWeeks:8,eventLimit:3}).eventForecastWeeks,8);
});

test('explicit multiday dates and category survive event normalization and snapshots',()=>{
  const event=normalizeEditorialEvent({title:'Vereinswochenende',description:'Gemeinsam feiern',date:'2027-02-20',end_date:'2027-02-21',category:'club'});
  const snapshot=editorialPublicSnapshot({kind:'newsletter'},[{id:'event',title:event.title,body:event.description,kind:'event',status:'ready',event_snapshot:event}]);
  assert.equal(snapshot.articles[0].event.end_date,'2027-02-21');
  assert.equal(snapshot.articles[0].event.category,'club');
  for(const patch of [{end_date:'2027-02-19'},{end_date:'2027-02-30'},{category:'invalid'}]) assert.throws(()=>normalizeEditorialEvent({...event,...patch}));
});

test('mail has one compact insertion with merged days and category rows; event details stay in the full reader',()=>{
  const issue={kind:'newsletter',title:'Februar',publishes_on:'2027-02-01',newsletter_calendar:{events:[
    {title:'Mitgliederversammlung',date:'2027-02-02',source:'Meetings'},
    {title:'Flohmarkt',date:'2027-02-03',source:'Jugendevents'},
    {title:'Bodensee Indoor Girls Cup 2027 – E- und D-Juniorinnen',date:'2027-02-20',source:'Jugendevents'},
    {title:'Bodensee Indoor Girls Cup 2027 – C- und B-Juniorinnen',date:'2027-02-21',source:'Jugendevents'},
  ]},articles:[
    {id:'hello',kind:'board',title:'Grußwort',body:'Herzlich willkommen!',status:'ready'},
    {id:'cup',kind:'event',title:'Bodensee Indoor Girls Cup 2027 – E- und D-Juniorinnen',event:{date:'2027-02-20'},body:'Ausführlicher Turnierbericht zum Weiterlesen.',status:'ready'},
    {id:'later',kind:'event',title:'Außerhalb des Ausblicks',event:{date:'2027-04-01'},body:'Dieser Text darf nicht in die E-Mail gelangen.',status:'ready'},
    {id:'news',kind:'free',title:'Vereinsgeschichte',body:'Danach geht es mit den Geschichten weiter.',status:'ready'},
  ]};
  const mail=renderEditorialNewsletter(issue,template,{preview:false});
  const $=load(mail.html),block=$('[data-newsletter-announcements]');
  assert.equal(block.find('[data-newsletter-event]').length,3);
  for(const group of ['club','flea','sport']) assert.equal(block.find(`[data-newsletter-${group}-events]`).length,1);
  assert.ok(block.text().includes('20.–21.02.2027'));
  assert.equal(block.text().split('Bodensee Indoor Girls Cup 2027').length-1,1);
  assert.equal(block.find('h2,h3').length,0);
  assert.equal($('#artikel-hello').parent().next().next().find('#artikel-news').length,1);
  for(const output of [mail.html,mail.text]) assert.doesNotMatch(output,/Ausführlicher Turnierbericht|Außerhalb des Ausblicks|Dieser Text darf nicht/);
  const reader=renderNewsletterReader(issue,template);
  assert.ok(reader.includes('Ausführlicher Turnierbericht zum Weiterlesen.'));
  const eventsOnly=renderEditorialNewsletter({...issue,newsletter_calendar:{events:[]},articles:[issue.articles[2]]},template,{preview:false});
  assert.doesNotMatch(eventsOnly.html+eventsOnly.text+eventsOnly.preheader,/Außerhalb des Ausblicks|Dieser Text darf nicht/);
});

test('tiles use homepage type colors, optional background images and a readable Outlook fallback',()=>{
  const issue={kind:'newsletter',title:'Termine',publishes_on:'2027-02-01',newsletter_calendar:{events:[
    {title:'Mitgliederversammlung',date:'2027-02-02'},
    {title:'Flohmarkt',date:'2027-02-03'},
    {title:'Fußballcup',date:'2027-02-04',image:{photo_url:'https://bsvnordstern.de/cup.jpg',alt:'Unser Turnier'}},
  ]},articles:[{title:'Grußwort',body:'Willkommen!',status:'ready'}]};
  const mail=renderEditorialNewsletter(issue,template,{preview:false});
  const $=load(mail.html),grid=$('[data-newsletter-event-grid]');
  assert.equal(grid.children('tbody').children('tr').length,2);
  assert.equal(grid.find('.newsletter-event-column[width="50%"]').length,4);
  assert.equal($('[data-newsletter-club-events] .newsletter-event-tile').attr('bgcolor'),'#164f32');
  assert.equal($('[data-newsletter-flea-events] .newsletter-event-tile').attr('bgcolor'),'#956315');
  const photo=$('[data-newsletter-sport-events] [data-newsletter-event-background]');
  assert.equal(photo.attr('background'),'https://bsvnordstern.de/cup.jpg');
  assert.match(photo.attr('style'),/background-image:linear-gradient[\s\S]*background-size:cover/);
  assert.match(photo.find('.newsletter-event-copy').attr('style'),/background-color:#092f20/);
  assert.equal($('[data-newsletter-event] img').length,0);
  assert.ok(mail.html.includes('<v:fill type="frame" src="https://bsvnordstern.de/cup.jpg"'));
  assert.ok(mail.text.includes('Unser Turnier: https://bsvnordstern.de/cup.jpg'));
  const branded=load(renderEditorialNewsletter({...issue,brand:{color_scheme:{background:'#ffffff',panel:'#eeeeee',primary:'#abcdef',accent:'#ff0000',surface:'#fafafa',ink:'#111111',muted:'#333333'}}},template,{preview:false}).html);
  assert.equal(branded('[data-newsletter-club-events] .newsletter-event-tile').attr('bgcolor'),'#164f32');
  assert.match(branded('[data-newsletter-event-background] .newsletter-event-copy').attr('style'),/background-color:#092f20/);
  assert.match(branded('[data-newsletter-club-events] .newsletter-event-copy a').attr('style'),/color:#ffffff/);
});

test('event backgrounds reject expiring export images and encode CSS delimiters',()=>{
  const issue={kind:'newsletter',title:'Termine',publishes_on:'2027-02-01',articles:[{title:'Grußwort',body:'Hallo',status:'ready'}],newsletter_calendar:{events:[
    {title:'Cup',date:'2027-02-04',image:{photo_url:'https://bsvnordstern.de/cup.jpg?token=private'}},
  ]}};
  assert.throws(()=>renderEditorialNewsletter(issue,template,{preview:false}),/dauerhaften öffentlichen Link/);
  issue.newsletter_calendar.events[0].image.photo_url="https://bsvnordstern.de/cup');color:red;.jpg";
  const $=load(renderEditorialNewsletter(issue,template,{preview:false}).html);
  const style=$('[data-newsletter-event-background]').attr('style');
  assert.ok(style.includes('cup%27%29;color:red;.jpg'));
  assert.ok(!style.includes("cup');color:red"));
});

const campId = '10000000-0000-4000-8000-000000000001';
const festId = '10000000-0000-4000-8000-000000000002';
const camp = {source_id:campId,event_type:'camp',category:'sport',title:'Fußballcamp',date:'2027-07-28',end_date:'2027-08-01',location:'Nordsternstadion'};
const fest = {source_id:festId,event_type:'celebration',title:'Winterfest',date:'2026-12-27'};

test('manual calendar search combines filters and includes every overlap of month and year',()=>{
  assert.equal(newsletterEventMatches(camp,{search:'fussball stadion',type:'camp',month:'08',year:'2027'}),true);
  for(const filter of [{type:'meeting'},{month:'06'},{year:'2026'},{search:'markt'}]) assert.equal(newsletterEventMatches(camp,filter),false);
  const multi={...camp,date:'2026-12-29',end_date:'2027-01-03'};
  assert.equal(newsletterEventMatches(multi,{year:'2027',month:'01'}),true);
  assert.equal(newsletterEventMatches(multi,{month:'01'}),true);
  assert.equal(newsletterEventMatches(multi,{year:'2026',month:'01'}),false);
});

test('weeks and number of automatic events can exceed the old ceilings or include all events',()=>{
  const events=Array.from({length:16},(_,i)=>({title:'Training '+i,date:'2027-04-04'}));
  const plan=newsletterEventPlan(events,'2026-12-20',{eventForecastWeeks:24});
  assert.equal(plan.events.length,16);
  assert.equal(newsletterEventPlan(events,'2026-12-20',{eventForecastWeeks:24,eventLimit:14}).events.length,14);
});

test('manual dates bypass the forecast and count, are deduplicated and can be used without automation',()=>{
  const input=[camp,fest,{...fest,source:'editorial'}, {title:'Treffen',date:'2026-12-20'}];
  const options={eventLimit:1,eventForecastWeeks:12,selectedEventIds:[campId,festId]};
  assert.deepEqual(newsletterEventPlan(input,'2026-12-20',options).events.map(e=>e.title),['Treffen','Winterfest','Fußballcamp']);
  const only={...options,eventForecastEnabled:false,selectedEventIds:[campId]};
  assert.deepEqual(newsletterEventPlan([camp,fest],'2026-12-20',only).events.map(e=>e.title),['Fußballcamp']);
  assert.equal(newsletterEventPlan([camp,fest],'2026-12-20',{...only,selectedEventIds:[]}).events.length,0);
});

test('only published calendar entries enter the reviewed snapshot, never a caller-provided event copy',()=>{
  const issue={kind:'newsletter',publishes_on:'2026-12-20',title:'Verein',newsletter_settings:{eventForecastEnabled:false,selectedEventIds:[campId]},
    articles:[{title:'Grußwort',body:'Hallo',status:'ready'}]};
  const calendar={events:[{...camp,description:'Unneeded text'},fest]};
  const frozen=newsletterCalendarSnapshot(issue,calendar);
  assert.equal(frozen.events.length,1);
  assert.equal(frozen.events[0].description,undefined);
  assert.throws(()=>newsletterCalendarSnapshot(issue,{events:[fest]}),/nicht mehr veröffentlicht/);
  const snapshot={...issue,newsletter_calendar:frozen};
  for (const preview of [true,false]) {
    const mail=renderEditorialNewsletter(snapshot,template,{preview});
    for(const output of [mail.html,mail.text,renderNewsletterReader(snapshot,template)]) {
      assert.match(output,/Fußballcamp/);
      assert.doesNotMatch(output,/Winterfest|Die nächsten 4 Wochen/);
    }
  }
  const settings=newsletterDefaults(issue);
  for(const ids of [[campId,campId],['unknown'],[camp],false]) assert.throws(()=>normalizeNewsletterSettings({...settings,selectedEventIds:ids}));
  assert.throws(()=>normalizeNewsletterSettings({...settings,eventForecastEnabled:'no'}));
});
