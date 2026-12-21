import { newsletterDefaults } from '../src/newsletter.mjs';
import {NEWSLETTER_EDITORS} from '../src/newsletter-recipients.mjs';
import assert from "node:assert/strict";
import { handleEditorial } from "../supabase/functions/social-media-admin-api/editorial.ts";
import { prepareEditorialPeople, withEditorialPeople } from '../supabase/functions/_shared/editorial-people.ts';

const centralEventId='20000000-0000-4000-8000-000000000001';
const centralEvent={id:centralEventId,title:'Urmel Bambini Cup',description:'Offizieller Veranstaltungstext',location:'Sportgelände',calendar_group:'youth-events',event_type:'tournament',date:'2027-05-01',end_date:'2027-05-02',all_day:true,team_types:['G'],registration_url:'https://example.org/anmelden',public_image_path:null};
Deno.test('event import ignores client copies and obtains canonical event details server-side',async()=>{
 const {db,calls}=database([{id:'issue'},[centralEvent],{id:'article',gallery_groups:[]}]);
 await handleEditorial(db,'actor',{action:'editorial_add_event',issueId:'issue',event:{source_id:centralEventId,source_kind:'club_event',title:'Manipuliert',description:'Manipuliert',url:'https://bad.example/'}});
 const insert=calls.find(call=>call.insert)?.insert;assert.equal(insert.title,centralEvent.title);assert.equal(insert.body,centralEvent.description);assert.equal(insert.event_snapshot.url,centralEvent.registration_url);assert.equal(insert.event_snapshot.source_kind,'club_event');
});
Deno.test('existing event references refresh draft rows and return the new issue version; archived rows stay frozen',async()=>{
 const article={id:'article',issue_id:'issue',title:'Alte Kopie',body:'Alt',kind:'event',version:1,status:'ready',gallery_groups:[],event_snapshot:{source_id:centralEventId}};
 const draft=database([[article],{id:'issue',version:4,kind:'newsletter'},[centralEvent],{...article,title:centralEvent.title,body:centralEvent.description,status:'review',version:2},{id:'issue',version:5,kind:'newsletter'}]);
 const result=await handleEditorial(draft.db,'actor',{action:'editorial_articles',issueId:'issue'});assert.equal(result.issue.version,5);assert.equal(result.articles[0].title,centralEvent.title);assert.equal(result.articles[0].status,'review');assert.equal(draft.calls.filter(call=>call.update).length,1);
 const archive=database([[article],{id:'issue',version:4,published_at:'2027-01-01'}]);const frozen=await handleEditorial(archive.db,'actor',{action:'editorial_articles',issueId:'issue'});assert.equal(frozen.articles[0].body,'Alt');assert.equal(archive.calls.length,2);
});
// Ordered query fake: also checks that updates use a version predicate.
function database(replies: any[]) {
  const calls: any[] = [];
  const db = {
    rpc(name: string, args: any) {
      calls.push({rpc:name,args});
      return Promise.resolve().then(()=>({data:replies.shift(),error:null}));
    },
    from(table: string) {
      const call: any = { table, filters: [] };
      calls.push(call);
      const query: any = new Proxy(
        {},
        {
          get(_target, key) {
            if (key === "then")
              return (resolve: any) =>
                resolve({ data: replies.shift(), error: null });
            return (...args: any[]) => {
              if (key === "update" || key === "insert" || key === "upsert") call[key] = args[0];
              if (key === "delete") call.delete = true;
              if (key === "eq") call.filters.push(args);
              return query;
            };
          },
        },
      );
      return query;
    },
  };
  return { db, calls };
}
const issue = { id: "issue", kind: "stadium" };
const current = {
  id: "article",
  issue_id: "issue",
  version: 2,
  body: "Alt",
  original_body: "Original",
  kind: "free",
};
const request = {
  action: "editorial_save_article",
  id: "article",
  issueId: "issue",
  version: 2,
  title: "Bericht",
  body: "Neu",
  status: "draft",
};
Deno.test('newsletter banner save retains layout, checks versions, and never accepts a foreign upload path',async()=>{
  const banner={id:crypto.randomUUID(),title:'Vereinsfest',mode:'upload',button:'Mitmachen',url:'/verein/termine/',
    foreground:'#ffffff',background:'#123456',alt:'Foto',ai:true,photo_path:'own/image.jpg'};
  const group={id:crypto.randomUUID(),items:[banner]};
  const issue={id:'newsletter',title:'Verein',kind:'newsletter',version:4,newsletter_settings:{banners:[group],layoutOrder:['banner:'+group.id,'own:lead'],maxWords:121}};
  const payload={action:'editorial_save_newsletter_banners',issueId:issue.id,version:4,
    banners:[{...group,items:[{...banner,photo_path:'other/image.jpg',photo_url:'https://example.org/foreign.jpg'}]}]};
  const ok=database([issue,{...issue,version:5}]);
  await handleEditorial(ok.db,'actor',payload);
  const settings=ok.calls[1].update.newsletter_settings;
  assert.deepEqual(ok.calls[1].filters,[['id','newsletter'],['kind','newsletter'],['version',4]]);
  assert.equal(settings.maxWords,121);
  assert.equal(settings.banners[0].items[0].photo_path,'own/image.jpg');
  assert.equal(settings.banners[0].items[0].photo_url,undefined);
  assert.equal(settings.banners[0].items[0].ai,true);
  assert.equal(settings.banners[0].items[0].url,'https://bsvnordstern.de/verein/termine/');
  await assert.rejects(handleEditorial(database([issue]).db,'actor',{...payload,version:3}),/geändert/);
  await assert.rejects(handleEditorial(database([{...issue,kind:'stadium'}]).db,'actor',payload),/Newsletter/);
  await assert.rejects(handleEditorial(database([{...issue,newsletter_settings:{}}]).db,'actor',payload),/hochladen/);
  const header=database([issue,{...issue,version:5}]);
  await handleEditorial(header.db,'actor',{action:'editorial_save_newsletter_settings',issueId:issue.id,version:4,settings:{...newsletterDefaults(issue),banners:[]}});
  assert.deepEqual(header.calls[1].update.newsletter_settings.banners,[group]);
});

Deno.test('newsletter cover action loads the Suite publication server-side and ignores caller-supplied images',async()=>{
 const cover={photo_url:'https://suite.bsvnordstern.de/covers/20000000-0000-4000-8000-000000000002.jpg',url:'https://suite.bsvnordstern.de/stadionheft/20000000-0000-4000-8000-000000000002?version=3'};
 const {db,calls}=database([]);
 assert.deepEqual(await handleEditorial(db,'actor',{action:'editorial_newsletter_stadium_cover',cover_url:'https://example.org/draft.jpg'},{loadStadiumCover:async()=>cover}),{cover});
 assert.equal(calls.length,0);
});
Deno.test('newsletter creation stores the selected or latest stadium edition in the same insert',async()=>{
 const fields={action:'editorial_save_issue',kind:'newsletter',title:'Neue Post',starts_on:'2026-11-01',closes_on:'2026-11-20',publishes_on:'2026-11-29'};
 for(const chosen of [undefined,'10000000-0000-4000-8000-000000000001']){
  const slug=chosen||'20000000-0000-4000-8000-000000000002';
  const {db,calls}=database([{id:'created',newsletter_settings:{stadiumIssue:slug}}]);
  const result=await handleEditorial(db,'actor',{...fields,...(chosen?{stadiumIssue:chosen}:{})},{loadStadiumCover:async(value='')=>{assert.equal(value,chosen||'');return {id:slug,slug};}});
  assert.equal(result.issue.newsletter_settings.stadiumIssue,slug);
  assert.equal(calls.length,1);
  assert.equal(calls[0].table,'editorial_issues');
  assert.deepEqual(calls[0].insert.newsletter_settings,{stadiumIssue:slug});
  assert.equal(calls[0].insert.created_by,'actor');
 }
 const unavailable=database([]);
 await assert.rejects(()=>handleEditorial(unavailable.db,'actor',fields,{loadStadiumCover:async()=>{throw Error('Nicht verfügbar');}}),/Nicht verfügbar/);
 assert.equal(unavailable.calls.length,0);
 const empty=database([{id:'created',newsletter_settings:{stadiumIssue:''}}]);
 await handleEditorial(empty.db,'actor',fields,{loadStadiumCover:async()=>null});
 assert.deepEqual(empty.calls[0].insert.newsletter_settings,{stadiumIssue:''});
});
Deno.test('planning changes retain other newsletter settings while changing the selected stadium edition',async()=>{
 const issue={id:'newsletter',kind:'newsletter',version:7,newsletter_settings:{maxWords:80,stadiumIssue:'20000000-0000-4000-8000-000000000002'}};
 const {db,calls}=database([issue,{...issue,version:8}]);
 await handleEditorial(db,'actor',{action:'editorial_save_issue',id:issue.id,version:7,kind:'newsletter',title:'Post',starts_on:'2026-11-01',closes_on:'2026-11-20',publishes_on:'2026-11-29',stadiumIssue:'10000000-0000-4000-8000-000000000001'},{loadStadiumCover:async(slug='')=>({id:slug,slug})});
 assert.deepEqual(calls[1].update.newsletter_settings,{maxWords:80,stadiumIssue:'10000000-0000-4000-8000-000000000001'});
 assert.ok(calls[1].filters.some(([key,value]:any[])=>key==='version'&&value===7));
});
Deno.test('newsletter deletion uses a service-only versioned RPC; legacy completion cannot bypass dispatch approval', async () => {
  const legacy=database([]);
  await assert.rejects(handleEditorial(legacy.db,'user',{action:'editorial_complete_newsletter',issueId:'newsletter',version:7}),/FREIGABE/);
  assert.equal(legacy.calls.length,0);
  for (const [action,operation] of [['editorial_delete_newsletter','delete']]) {
    const {db,calls}=database([{removed:true}]);
    await handleEditorial(db,'user',{action,issueId:'newsletter',version:7});
    assert.deepEqual(calls,[{rpc:'manage_editorial_newsletter',args:{target:'newsletter',expected_version:7,operation}}]);
    for (const version of [null,0,-1,'7',1.5]) {
      const invalid=database([]);
      await assert.rejects(handleEditorial(invalid.db,'user',{action,issueId:'newsletter',version}));
      assert.equal(invalid.calls.length,0);
    }
  }
});
Deno.test('stadium layout checks item ownership and uses a version- and kind-checked write', async () => {
  const target = {id:'stadium',kind:'stadium',version:7};
  const settings = {order:['block:calendar','article:story'],hidden:['block:contacts'],eventForecastWeeks:6,eventLimit:8};
  const payload = {action:'editorial_save_stadium_layout',issueId:target.id,version:target.version,settings};
  const {db,calls}=database([target,[{id:'story'}],{...target,version:8}]);
  await handleEditorial(db,'actor',payload);
  assert.deepEqual(calls[2].update,{stadium_layout:settings});
  assert.ok(calls[2].filters.some(([key,value]:any[])=>key==='version'&&value===7));
  assert.ok(calls[2].filters.some(([key,value]:any[])=>key==='kind'&&value==='stadium'));
  const invalid=database([target,[{id:'story'}]]);
  await assert.rejects(() => handleEditorial(invalid.db,'actor',{...payload,settings:{...settings,hidden:['article:other-issue']}}),/nicht mehr verfügbar/);
  assert.equal(invalid.calls.length,2);
  const stale=database([target,[{id:'story'}],null]);
  await assert.rejects(() => handleEditorial(stale.db,'actor',payload),/geändert/);
});

Deno.test('stadium deletion delegates only the confirmed issue version to the stadium RPC', async () => {
  const {db,calls}=database([{removed:true}]);
  const payload = {action:'editorial_delete_stadium',issueId:'stadium',version:7};
  assert.deepEqual(await handleEditorial(db,'actor',payload),{removed:true});
  assert.deepEqual(calls,[{rpc:'delete_editorial_stadium',args:{target:'stadium',expected_version:7}}]);
  const invalid=database([]);
  await assert.rejects(() => handleEditorial(invalid.db,'actor',{...payload,version:'7'}),/neu laden/);
  assert.equal(invalid.calls.length,0);
});

Deno.test('waiver is an explicit versioned coach-only action that keeps text and can be reversed', async () => {
  const coach = {...current, kind:'coach', status:'ready'};
  const {db,calls}=database([coach,{...coach,status:'waived',version:3}]);
  await handleEditorial(db,'user',{action:'editorial_waive_article',id:coach.id,version:2,waived:true});
  assert.equal(calls[1].update.status,'waived');
  assert.equal(calls[1].update.body,undefined);
  assert.equal(calls[1].update.approved_at,null);
  assert.equal(calls[1].update.updated_by,'user');
  assert.ok(calls[1].filters.some(([key,value]:any[])=>key==='version' && value===2));
  for(const body of ['', 'Existing draft']) {
    const revoked=database([{...coach,status:'waived',body},{...coach,status:body?'review':'draft'}]);
    await handleEditorial(revoked.db,'user',{action:'editorial_waive_article',id:coach.id,version:2,waived:false});
    assert.equal(revoked.calls[1].update.status,body?'review':'draft');
  }
  for(const input of [{...coach,version:3},{...coach,kind:'sports'},{...coach,kind:'free'}]) {
    const denied=database([input]);
    await assert.rejects(handleEditorial(denied.db,'user',{action:'editorial_waive_article',id:coach.id,version:2,waived:true}));
    assert.ok(denied.calls.every(call=>!call.update));
  }
  const race=database([coach,null]);
  await assert.rejects(handleEditorial(race.db,'user',{action:'editorial_waive_article',id:coach.id,version:2,waived:true}),/geändert/);
  const approve=database([{...coach,status:'waived'}]);
  await assert.rejects(handleEditorial(approve.db,'user',{action:'editorial_approve_article',id:coach.id,version:2}),/Verzicht aufheben/);
  const edit=database([issue,{...coach,status:'waived'}]);
  await assert.rejects(handleEditorial(edit.db,'user',request),/Verzicht aufheben/);
  const bypass=database([issue,coach]);
  await assert.rejects(handleEditorial(bypass.db,'user',{...request,status:'waived'}),/Verzicht-Button/);
});
Deno.test('people are resolved from office/team assignments and client-supplied names or portraits are ignored', async () => {
  const board = { ...current, kind: 'board', title: 'Grußwort', author: '', department_id: null };
  const { db, calls } = database([issue, board,
    [{ id: 'chair', display_name: 'Vorstand', roles: ['1. Vorstand'], source_photo_url: null }],
    { ...board, version: 3 }]);
  await handleEditorial(db, 'user', { ...request, body: 'Alt', title: 'Grußwort', person_ids: ['chair'], author: 'Forged', people_snapshot: [{ photo_url: 'https://evil.example/' }] });
  assert.equal(calls[3].update.author, 'Vorstand');
  assert.deepEqual(calls[3].update.people_snapshot, [{person_id:'chair',name:'Vorstand',role:'1. Vorstand',source_photo_url:null,photo_path:null}]);
  assert.equal(calls[3].update.status, 'review');
  const invalid = database([issue, { ...current, kind:'coach', team_id:'first' },
    [{id:'wrong',display_name:'Falsches Team',roles:['Trainer'],teams:[{team_id:'second',role:'Trainer'}]}]]);
  await assert.rejects(handleEditorial(invalid.db, 'user', {...request,person_ids:['wrong']}), /Funktion oder Mannschaft/);
  assert.ok(invalid.calls.every(call=>!call.update));
});
Deno.test('selected portraits are copied privately, reused on text edits and signed without exposing storage paths', async () => {
  const person={id:'chair',display_name:'Vorstand',roles:['1. Vorstand'],source_photo_url:'https://gerinjo.github.io/bsv-website/images/portrait.png'};
  const {db}=database([[person],[person]]);
  const uploads:any[]=[],removed:any[]=[];
  (db as any).storage={from(bucket:string){assert.equal(bucket,'editorial-portraits');return {
    upload:async(path:string,bytes:any)=>{uploads.push({path,bytes});return {error:null};},
    remove:async(paths:string[])=>{removed.push(...paths);return {error:null};},
    createSignedUrl:async(path:string)=>({data:{signedUrl:'https://example.org/signed/'+path},error:null}),
  };}};
  const previousFetch=globalThis.fetch;let fetches=0;
  globalThis.fetch=async(url,options)=>{fetches++;assert.equal(options?.redirect,'manual');if(String(url).startsWith('https://gerinjo.github.io/'))return new Response(null,{status:301,headers:{location:'https://bsvnordstern.de/images/portrait.png'}});return new Response(Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG1kAAAAASUVORK5CYII='),c=>c.charCodeAt(0)),{headers:{'content-type':'image/png'}});};
  try {
    const first=await prepareEditorialPeople(db,'issue',{kind:'board'},['chair']);
    assert.equal(uploads.length,1);
    const second=await prepareEditorialPeople(db,'issue',{kind:'board',people_snapshot:first.people},['chair']);
    assert.equal(fetches,2);assert.equal(uploads.length,1);
    await second.cleanup();assert.equal(removed.length,0);
    const result=await withEditorialPeople(db,{articles:[{people:[{name:'Vorstand',role:'1. Vorstand',photo_path:first.people[0].photo_path}]}]});
    assert.ok(result.articles[0].people[0].photo_url);
    assert.equal(result.articles[0].people[0].photo_path,undefined);
    await first.cleanup();assert.equal(removed.length,1);
  } finally {globalThis.fetch=previousFetch;}
});
Deno.test('automatic youth sources cannot be edited or approved through manual article endpoints', async () => {
  const automatic = { ...current, automatic_sports: true, kind: 'sports' };
  const editing = database([issue, automatic]);
  await assert.rejects(handleEditorial(editing.db, 'user', request), /automatisch/);
  assert.ok(editing.calls.every(call => !call.update));
  const approval = database([automatic]);
  await assert.rejects(handleEditorial(approval.db, 'user', { action: 'editorial_approve_article', id: current.id, version: 2 }), /automatisch/);
  assert.ok(approval.calls.every(call => !call.update));
});
Deno.test('sport refresh adds missing A–D teams without overwriting existing articles', async () => {
  const { db, calls } = database([
    issue,
    [{ id: 'first', slug: 'herren-1', name: 'Herren', active: true }, { id: 'youth', name: 'C1-Junioren', active: false }],
    [{ team_id: 'first', template_key: 'sports:first' }],
    null,
    [{ team_id: 'first', body: 'Reviewed' }, { team_id: 'youth', body: '' }],
  ]);
  const result: any = await handleEditorial(db, 'user', { action: 'editorial_prepare_sports', issueId: 'issue' });
  assert.equal(calls[3].upsert.length, 1);
  assert.equal(calls[3].upsert[0].team_id, 'youth');
  assert.equal(calls[3].upsert[0].body, undefined);
  assert.equal(result.articles[0].body, 'Reviewed');
});
Deno.test('a team without a table can still refresh previously imported match results', async () => {
  const old = { ...current, kind: 'sports', team_id: 'd3', source_snapshot: { table: null, lastMatches: [{ score: '0:0' }] } };
  const { db, calls } = database([old, { publishes_on: '2026-09-27' }, { id: 'd3', name: 'D3-Junioren', website_path: 'jugend/u13-d3' }, [], [], null, { ...old, version: 3 }]);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url: any) => new Response(String(url).includes('/widget/')
    ? '<script id="__NEXT_DATA__">' + JSON.stringify({ props: { pageProps: { nextMatches: [], previousMatches: [{ id: 'match', status: 'acknowledged', kickoff: { date: '01.01.2026', time: '14:00' }, homeTeam: { name: 'BSV' }, guestTeam: { name: 'Gast' }, result: { homeResult: '2', guestResult: '0' } }] } } }) + '</script>'
    : '<div data-type="team-matches" data-id="af96d999-a7ba-432a-87c5-439ab401516d"></div>');
  try {
    await handleEditorial(db, 'user', { action: 'editorial_sports', id: 'article', version: 2 });
    assert.equal(calls[5].rpc, 'team_photo_source');
    assert.equal(calls[6].update.source_snapshot.lastMatches[0].score, '2:0');
    assert.equal(calls[6].update.status, 'ready');
    assert.equal(calls[6].update.automatic_sports, true);
  } finally { globalThis.fetch = originalFetch; }
});
Deno.test("a saved cover survives a temporary signed URL failure", async () => {
  const { db } = database([
    { ...issue, version: 1 },
    { ...issue, version: 2, cover_path: "issue/saved.png" },
  ]);
  let removed = false;
  Object.assign(db, {
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
        createSignedUrl: async () => ({ error: new Error("Signing unavailable") }),
        remove: async () => { removed = true; return { error: null }; },
      }),
    },
  });
  await assert.rejects(handleEditorial(db, "user", {
    action: "editorial_cover",
    issueId: issue.id,
    version: 1,
    dataUrl: "data:image/png;base64,iVBORw0KGgo=",
  }), /Signing unavailable/);
  assert.equal(removed, false);
});
Deno.test("saving a stale article fails before any write", async () => {
  const { db, calls } = database([issue, current]);
  await assert.rejects(
    handleEditorial(db, "user", { ...request, version: 1 }),
    /zwischenzeitlich/,
  );
  assert.ok(calls.every((call) => !call.update));
});
Deno.test(
  "AI outage retains the raw saved text and original, and reports a warning",
  async () => {
    Deno.env.delete("GROQ_API_KEY");
    Deno.env.delete("EDITORIAL_GROQ_MODEL");
    const saved = { ...current, version: 3, body: "Neu", original_body: "Neu" };
    const { db, calls } = database([issue, current, saved]);
    const result: any = await handleEditorial(db, "user", request);
    assert.equal(result.article.body, "Neu");
    assert.match(result.warning, /gespeichert/);
    assert.equal(calls[2].update.original_body, "Neu");
    assert.equal(calls[2].update.status, "review");
    assert.ok(
      calls[2].filters.some(
        ([key, value]: any[]) => key === "version" && value === 2,
      ),
    );
  },
);
Deno.test("save cannot bypass the explicit approval action", async () => {
  const { db, calls } = database([issue, current]);
  await assert.rejects(
    handleEditorial(db, "user", { ...request, body: "Alt", status: "ready" }),
    /Freigabe-Button/,
  );
  assert.ok(calls.every((call) => !call.update));
});
Deno.test(
  "explicit approval checks the saved version and preserves the text",
  async () => {
    const { db, calls } = database([
      current,
      { ...current, status: "ready", version: 3 },
    ]);
    const result: any = await handleEditorial(db, "user", {
      action: "editorial_approve_article",
      id: "article",
      version: 2,
    });
    assert.equal(result.article.status, "ready");
    assert.equal(calls[1].update.status, "ready");
    assert.equal(calls[1].update.approved_by, "user");
    assert.equal(calls[1].update.body, undefined);
    assert.ok(
      calls[1].filters.some(
        ([key, value]: any[]) => key === "version" && value === 2,
      ),
    );
  },
);
Deno.test("an empty contribution cannot be marked ready", async () => {
  const { db, calls } = database([issue, current]);
  await assert.rejects(
    handleEditorial(db, "user", { ...request, body: " ", status: "ready" }),
    /leer/,
  );
  assert.ok(calls.every((call) => !call.update));
});
Deno.test(
  "a race after loading an article is rejected by the conditional write",
  async () => {
    const { db } = database([issue, current, null]);
    await assert.rejects(
      handleEditorial(db, "user", request),
      /zwischenzeitlich/,
    );
  },
);

Deno.test("a later author edit survives a slow AI response", async () => {
  const saved = { ...current, version: 3, body: "Neu", original_body: "Neu" };
  const newer = { ...saved, version: 4, body: "Neuere redaktionelle Änderung" };
  const { db, calls } = database([issue, current, saved, null, newer]);
  const originalFetch = globalThis.fetch;
  Deno.env.set("GROQ_API_KEY", "test");
  Deno.env.set("EDITORIAL_GROQ_MODEL", "test-model");
  globalThis.fetch = async () =>
    Response.json({choices:[{finish_reason:'stop',message:{content:'KI-Fassung'}}]});
  try {
    const result: any = await handleEditorial(db, "user", request);
    assert.equal(result.article.body, newer.body);
    assert.match(result.warning, /neuere Änderung/);
    assert.ok(
      calls[3].filters.some(
        ([key, value]: any[]) => key === "version" && value === 3,
      ),
    );
  } finally {
    globalThis.fetch = originalFetch;
    Deno.env.delete("GROQ_API_KEY");
    Deno.env.delete("EDITORIAL_GROQ_MODEL");
  }
});
Deno.test('gallery uploads are rolled back when the article version changes before saving', async()=>{
 const {db}=database([issue,current,null]);const uploaded:string[]=[],removed:string[]=[];
 (db as any).storage={from(bucket:string){assert.equal(bucket,'editorial-galleries');return {
  upload:async(path:string)=>{uploaded.push(path);return {error:null};},remove:async(paths:string[])=>{removed.push(...paths);return {error:null};},
 };}};
 await assert.rejects(handleEditorial(db,'user',{...request,gallery_groups:[{id:'group',title:'Galerie',cover_id:'image',images:[{id:'image',alt:'Bild',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG1kAAAAASUVORK5CYII='}]}]}),/geändert/);
 assert.equal(uploaded.length,1);assert.deepEqual(removed,uploaded);
});

Deno.test('deleting further articles protects fixed rubrics, checks versions and retains published assets', async () => {
  for (const kind of ['free', 'event', 'coach']) {
    const article = {...current, kind, team_id: kind === 'coach' ? 'youth-team' : null};
    const {db,calls} = database([article, ...(kind === 'coach' ? [{slug:'b-jugend'}] : []), {id:article.id}]);
    assert.deepEqual(await handleEditorial(db,'user',{action:'editorial_delete_article',id:article.id,version:2}), {removed:true});
    const deletion = calls.find(call=>call.delete);
    assert.deepEqual(deletion.filters, [['id',article.id],['version',2],['kind',kind]]);
    assert.ok(calls.every(call=>['editorial_articles','social_teams'].includes(call.table)));
  }
  for (const article of [{...current,kind:'board'}, {...current,kind:'youth'}, {...current,kind:'sports'}, {...current,automatic_sports:true}, ...['herren-1','herren-2','frauen-1','frauen-2'].map(slug=>({...current,kind:'coach',team_id:slug}))]) {
    const denied = database([article, {slug:'team_id' in article ? article.team_id : null}]);
    await assert.rejects(handleEditorial(denied.db,'user',{action:'editorial_delete_article',id:article.id,version:2}), /Nur weitere Beiträge/);
    assert.ok(denied.calls.every(call=>!call.delete));
  }
  const stale=database([{...current,version:3}]);
  await assert.rejects(handleEditorial(stale.db,'user',{action:'editorial_delete_article',id:current.id,version:2}),/geändert/);
  assert.ok(stale.calls.every(call=>!call.delete));
  const race=database([current,null]);
  await assert.rejects(handleEditorial(race.db,'user',{action:'editorial_delete_article',id:current.id,version:2}),/geändert/);
});

Deno.test('cover configuration is versioned and rejects references outside this issue or active teams',async()=>{
 const {editorialCoverDefaults}=await import('../src/editorial-publication.mjs');
 const settings={...editorialCoverDefaults({...issue,title:'Heft',publishes_on:'2026-09-27'},[]),articles:[{id:'article',alias:'Teaser'}],teamSlugs:['herren-1']};
 const request={action:'editorial_save_cover_settings',issueId:'issue',version:2,settings};
 const entries=[{id:'article',kind:'free'}],teams=[{slug:'herren-1'}];
 const success=database([{...issue,version:2},entries,teams,{...issue,version:3,cover_settings:settings}]);
 await handleEditorial(success.db,'user',request);
 assert.deepEqual(success.calls[3].update,{cover_settings:settings});assert.deepEqual(success.calls[3].filters,[['id','issue'],['version',2]]);
 for(const [articles,allowedTeams] of [[[],teams],[[{id:'article',kind:'sports'}],teams],[entries,[]]]){
  const denied=database([{...issue,version:2},articles,allowedTeams]);
  await assert.rejects(handleEditorial(denied.db,'user',request),/nicht verfügbare/);assert.ok(denied.calls.every(call=>!call.update));
 }
 const stale=database([{...issue,version:3}]);await assert.rejects(handleEditorial(stale.db,'user',request),/geändert/);assert.ok(stale.calls.every(call=>!call.update));
 const race=database([{...issue,version:2},entries,teams,null]);await assert.rejects(handleEditorial(race.db,'user',request),/geändert/);
});

Deno.test('existing cover metadata can be saved without uploading or replacing the image',async()=>{
 const original={...issue,title:'Heft',version:2,cover_path:'issue/original.jpg'};
 const request={action:'editorial_cover',issueId:issue.id,version:2,alt:'Neue Bildbeschreibung',credit:'Foto: Verein'};
 const saved={...original,version:3,cover_alt:request.alt,cover_credit:request.credit};
 const {db,calls}=database([original,saved]);
 Object.assign(db,{storage:{from:()=>({createSignedUrl:async(path:string)=>{assert.equal(path,original.cover_path);return {data:{signedUrl:'https://example.org/original.jpg'},error:null};}})}});
 const result=await handleEditorial(db,'user',request);
 assert.ok(result && 'issue' in result && result.issue);
 assert.equal(result.issue.cover_path,original.cover_path);assert.equal(result.issue.cover_alt,request.alt);
 assert.deepEqual(calls[1].update,{cover_alt:request.alt,cover_credit:request.credit});assert.deepEqual(calls[1].filters,[['id',issue.id],['version',2]]);
 for (const value of [{...original,version:3},{...original,cover_path:null}]){
   const denied=database([value]);await assert.rejects(handleEditorial(denied.db,'user',request));assert.ok(denied.calls.every(call=>!call.update));
 }
 const long=database([original]);await assert.rejects(handleEditorial(long.db,'user',{...request,alt:'x'.repeat(301)}),/300 Zeichen/);assert.ok(long.calls.every(call=>!call.update));
 const race=database([original,null]);await assert.rejects(handleEditorial(race.db,'user',request),/geändert/);
});

Deno.test('saving cover defaults validates selections and atomically saves with version and actor', async () => {
 const settings={showNumber:true,number:'07',showNamePart1:true,namePart1:'VEREIN',showNamePart2:true,namePart2:'news.',showHeadline:true,headline:'Heimspiel',showDate:true,articles:[{id:'article',alias:'Vorstand'}],teamSlugs:['herren-1']};
 const currentIssue={...issue,version:5};
 const {db,calls}=database([currentIssue,[{id:'article',kind:'board'}],[{slug:'herren-1'}],{...currentIssue,version:6,cover_settings:settings}]);
 const result=await handleEditorial(db,'actor',{action:'editorial_save_cover_defaults',issueId:'issue',version:5,settings});
 assert.ok(result && 'issue' in result);
 assert.equal(result.issue.version,6);
 assert.deepEqual(calls[3],{rpc:'save_editorial_cover_defaults',args:{target:'issue',expected_version:5,settings,actor:'actor'}});
 for(const invalid of [{...currentIssue,version:6},{...currentIssue,kind:'newsletter'}]) {
  const fake=database([invalid]);
  await assert.rejects(()=>handleEditorial(fake.db,'actor',{action:'editorial_save_cover_defaults',issueId:'issue',version:5,settings}));
  assert.equal(fake.calls.length,1);
 }
 const foreign=database([currentIssue,[],[{slug:'herren-1'}]]);
 await assert.rejects(()=>handleEditorial(foreign.db,'actor',{action:'editorial_save_cover_defaults',issueId:'issue',version:5,settings}));
 assert.equal(foreign.calls.some(call=>call.rpc),false);
});

Deno.test('editorial list and issue creation include disabled second adult teams without youth greetings',async()=>{
 const teams=[{id:'second-men',slug:'herren-2',name:'Zweite Herren',active:false},{id:'second-women',slug:'frauen-2',name:'Zweite Frauen',active:false},{id:'young',slug:'u15-junioren',name:'C-Jugend',active:false}];
 const listing=database([[],teams,[],[]]);
 const listed:any=await handleEditorial(listing.db,'actor',{action:'editorial_list'});
 assert.deepEqual(listed.newsletterEditors,NEWSLETTER_EDITORS);
 const stadiumOnly:any=await handleEditorial(database([[],teams,[],[]]).db,'actor',{action:'editorial_list'},{allowedKinds:['stadium']});
 assert.equal(stadiumOnly.newsletterEditors,undefined);
 assert.equal(listed.teams[0].active,true);assert.equal(listed.teams[1].active,true);assert.equal(teams[0].active,false);
 const creation=database([teams,{id:'new'}]);
 await handleEditorial(creation.db,'actor',{action:'editorial_save_issue',kind:'stadium',title:'Neu',starts_on:'2026-09-22',closes_on:'2026-09-23',publishes_on:'2026-09-27'});
 assert.deepEqual(creation.calls[1].args.articles.filter((a:any)=>a.kind==='coach').map((a:any)=>a.team_id),['second-men','second-women']);
 assert.equal(creation.calls[1].args.articles.filter((a:any)=>a.kind==='sports').length,3);
 const settings={showNumber:true,number:'01',showNamePart1:true,namePart1:'Verein',showNamePart2:true,namePart2:'News',showHeadline:true,headline:'Heft',showDate:true,articles:[],teamSlugs:['herren-2','frauen-2']};
 const cover=database([{...issue,version:1},[],teams,{...issue,version:2}]);
 await handleEditorial(cover.db,'actor',{action:'editorial_save_cover_settings',issueId:'issue',version:1,settings});
 assert.deepEqual(cover.calls[3].update.cover_settings.teamSlugs,['herren-2','frauen-2']);
});

Deno.test('Groq revision replaces only the saved version while retaining its original text',async()=>{
 const saved={...current,version:3,body:'Neu',original_body:'Neu'};
 const revised={...saved,version:4,body:'Neu formuliert.'};
 const {db,calls}=database([issue,current,saved,revised]);
 const oldFetch=globalThis.fetch;
 Deno.env.set('GROQ_API_KEY','test');Deno.env.set('EDITORIAL_GROQ_MODEL','openai/gpt-oss-120b');
 globalThis.fetch=async(url,options)=>{
  assert.equal(String(url),'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(JSON.parse(JSON.parse(String(options?.body)).messages[1].content).text,'Neu');
  return Response.json({choices:[{finish_reason:'stop',message:{content:'Neu formuliert.'}}]});
 };
 try{
  const result:any=await handleEditorial(db,'user',request);
  assert.equal(result.rewritten,true);assert.equal(result.warning,'');
  assert.equal(result.article.body,'Neu formuliert.');assert.equal(result.article.original_body,'Neu');
  assert.equal(calls[3].update.status,'review');assert.equal(calls[3].update.original_body,undefined);
 }finally{globalThis.fetch=oldFetch;Deno.env.delete('GROQ_API_KEY');Deno.env.delete('EDITORIAL_GROQ_MODEL');}
});
Deno.test('a Groq rate limit leaves the saved input in place without a second write',async()=>{
 const saved={...current,version:3,body:'Neu',original_body:'Neu'};
 const {db,calls}=database([issue,current,saved]);const oldFetch=globalThis.fetch;
 Deno.env.set('GROQ_API_KEY','test');Deno.env.set('EDITORIAL_GROQ_MODEL','model');
 globalThis.fetch=async()=>Response.json({error:{code:'rate_limit_exceeded'}},{status:429});
 try{
  const result:any=await handleEditorial(db,'user',request);
  assert.equal(result.rewritten,false);assert.equal(result.article.body,'Neu');assert.match(result.warning,/Text gespeichert.*Groq-Anfragelimit/);
  assert.equal(calls.filter((call:any)=>call.update).length,1);
 }finally{globalThis.fetch=oldFetch;Deno.env.delete('GROQ_API_KEY');Deno.env.delete('EDITORIAL_GROQ_MODEL');}
});

Deno.test('newsletter layout validates live article membership and saves only settings with a version guard',async()=>{
 const issue={id:'newsletter',kind:'newsletter',version:4,newsletter_settings:{maxWords:80,stadiumIssue:'',name:'Meine Post'},newsletter_selection:{articles:[{id:'import',kind:'sports'}]}};
 const own=[{id:'own',kind:'free',status:'ready'},{id:'waived',kind:'coach',status:'waived'}];
 const payload={action:'editorial_save_newsletter_layout',issueId:issue.id,version:4,articleOrder:['stadium:import','own:own']};
 const success=database([issue,own,{...issue,version:5}]);
 await handleEditorial(success.db,'actor',payload);
 assert.deepEqual(success.calls[2].update,{newsletter_settings:{...issue.newsletter_settings,articleOrder:payload.articleOrder,layoutOrder:[]}});
 assert.deepEqual(success.calls[2].filters,[['id','newsletter'],['version',4]]);
 for(const articleOrder of [['own:missing'],['own:waived'],['stadium:other-issue']]){
  const invalid=database([issue,own]);
  await assert.rejects(()=>handleEditorial(invalid.db,'actor',{...payload,articleOrder}),/nicht mehr verfügbare/);
  assert.ok(invalid.calls.every(call=>!call.update));
 }
 for(const invalidIssue of [{...issue,kind:'stadium'},{...issue,version:5}]){
  const invalid=database([invalidIssue]);
  await assert.rejects(()=>handleEditorial(invalid.db,'actor',payload));
  assert.equal(invalid.calls.length,1);
 }
 const race=database([issue,own,null]);
 await assert.rejects(()=>handleEditorial(race.db,'actor',payload),/geändert/);
 const malformed=database([]);
 await assert.rejects(()=>handleEditorial(malformed.db,'actor',{...payload,articleOrder:['own:own','own:own']}),/Reihenfolge/);
 assert.equal(malformed.calls.length,0);
 const reset=database([issue,own,{...issue,version:5}]);
 await handleEditorial(reset.db,'actor',{...payload,articleOrder:[]});
 assert.deepEqual(reset.calls[2].update.newsletter_settings.articleOrder,[]);
});

Deno.test('saving newsletter appearance preserves the independently saved article layout',async()=>{
 const issue={id:'newsletter',kind:'newsletter',version:4,title:'Meine Post',newsletter_settings:{articleOrder:['stadium:import','own:own'],layoutHidden:['own:own']}};
 const {db,calls}=database([issue,{...issue,version:5}]);
 await handleEditorial(db,'actor',{action:'editorial_save_newsletter_settings',issueId:issue.id,version:4,settings:{...newsletterDefaults(issue),articleOrder:[],name:'Neuer Name'}});
 assert.deepEqual(calls[1].update.newsletter_settings.articleOrder,issue.newsletter_settings.articleOrder);
 assert.deepEqual(calls[1].update.newsletter_settings.layoutHidden,issue.newsletter_settings.layoutHidden);
 assert.equal(calls[1].update.newsletter_settings.name,'Neuer Name');
});

Deno.test('newsletter visibility updates an available entry independently of its saved order',async()=>{
 const issue={id:'newsletter',kind:'newsletter',version:4,title:'Meine Post',newsletter_settings:{layoutOrder:['own:own','block:announcements'],layoutHidden:['own:removed']}};
 const articles=[{id:'own',kind:'free',status:'draft'}];
 const request={action:'editorial_save_newsletter_layout',issueId:issue.id,version:4,visibility:{key:'own:own',hidden:true}};
 const write=database([issue,articles,{...issue,version:5}]);
 await handleEditorial(write.db,'actor',request);
 const settings=write.calls[2].update.newsletter_settings;
 assert.deepEqual(settings.layoutHidden,['own:removed','own:own']);
 assert.deepEqual(settings.layoutOrder,issue.newsletter_settings.layoutOrder);
 assert.deepEqual(write.calls[2].filters,[['id','newsletter'],['version',4]]);
 const visible=database([{...issue,newsletter_settings:settings},articles,{...issue,version:5}]);
 await handleEditorial(visible.db,'actor',{...request,visibility:{key:'own:own',hidden:false}});
 assert.deepEqual(visible.calls[2].update.newsletter_settings.layoutHidden,['own:removed']);
 for(const key of ['own:another-issue','block:footer']){
  const denied=database([issue,articles]);
  await assert.rejects(handleEditorial(denied.db,'actor',{...request,visibility:{key,hidden:true}}),/nicht mehr verfügbar/);
  assert.ok(denied.calls.every(call=>!call.update));
 }
});

Deno.test('full newsletter layout saves system and sponsor blocks while rejecting unavailable blocks',async()=>{
 const issue={id:'newsletter',kind:'newsletter',version:4,title:'Meine Post',newsletter_settings:{name:'Meine Post',articleOrder:['stadium:import','own:own']},newsletter_selection:{articles:[{id:'import',kind:'sports'}]}};
 const own=[{id:'own',kind:'free',status:'ready'}];
 const layoutOrder=['sponsor:group-0','own:own','block:announcements','stadium:import','block:stadium'];
 const payload={action:'editorial_save_newsletter_layout',issueId:issue.id,version:4,layoutOrder};
 const ok=database([issue,own,{...issue,version:5}]);
 await handleEditorial(ok.db,'actor',payload);
 assert.deepEqual(ok.calls[2].update.newsletter_settings,{...issue.newsletter_settings,layoutOrder});
 for(const unavailable of [['sponsor:group-9'],['own:foreign']]){
  const invalid=database([issue,own]);await assert.rejects(()=>handleEditorial(invalid.db,'actor',{...payload,layoutOrder:unavailable}),/nicht mehr verfügbare/);
  assert.ok(invalid.calls.every(call=>!call.update));
 }
 const reset=database([issue,own,{...issue,version:5}]);await handleEditorial(reset.db,'actor',{...payload,layoutOrder:[]});
 assert.deepEqual(reset.calls[2].update.newsletter_settings.articleOrder,[]);
 const appearance=database([{...issue,newsletter_settings:{...issue.newsletter_settings,layoutOrder}},{...issue,version:5}]);
 await handleEditorial(appearance.db,'actor',{action:'editorial_save_newsletter_settings',issueId:issue.id,version:4,settings:{...newsletterDefaults(issue),name:'Neuer Header',layoutOrder:[]}});
 assert.deepEqual(appearance.calls[1].update.newsletter_settings.layoutOrder,layoutOrder);
});

Deno.test('newsletter settings are kind-checked, validated and saved with optimistic concurrency', async () => {
  const issue={id:'newsletter',kind:'newsletter',version:5,title:'Herbstpost'};
  const settings={...newsletterDefaults(issue),name:'Sternenpost',number:'02',eventForecastWeeks:8,eventLimit:3};
  const request={action:'editorial_save_newsletter_settings',issueId:issue.id,version:5,settings};
  const saved={...issue,version:6,newsletter_settings:settings};
  const result=database([issue,saved]);
  assert.deepEqual(await handleEditorial(result.db,'actor',request),{issue:saved});
  assert.deepEqual(result.calls[1].update,{newsletter_settings:settings});
  assert.ok(result.calls[1].filters.some(([key,value]:any[])=>key==='id' && value===issue.id));
  assert.ok(result.calls[1].filters.some(([key,value]:any[])=>key==='version' && value===5));
  for(const invalid of [{...issue,kind:'stadium'},{...issue,version:6}]) {
    const denied=database([invalid]);
    await assert.rejects(handleEditorial(denied.db,'actor',request));
    assert.ok(denied.calls.every(call=>!call.update));
  }
  const malformed=database([]);
  await assert.rejects(handleEditorial(malformed.db,'actor',{...request,settings:{...settings,name:'x'.repeat(81)}}));
  assert.equal(malformed.calls.length,0);
  const race=database([issue,null]);
  await assert.rejects(handleEditorial(race.db,'actor',request),/geändert/);
});

const sourcePublication={issue_id:'10000000-0000-4000-8000-000000000001',issue_version:7,published_at:'2026-09-24T12:00:00Z',snapshot:{kind:'stadium',title:'Veröffentlichtes Heft',articles:[{id:'published-article',title:'Öffentlicher Beitrag',status:'ready',body:'Veröffentlichter Text. '.repeat(40)},{id:'draft',title:'Entwurf',status:'draft',body:'Nicht freigegeben'}]}};
const newsletterIssue={id:'newsletter',kind:'newsletter',version:3};
Deno.test('newsletter source reads only the pinned publication and returns shortened public articles',async()=>{
  const {db,calls}=database([sourcePublication]);
  const result=await handleEditorial(db,'user',{action:'editorial_newsletter_source',sourceIssueId:sourcePublication.issue_id,sourceVersion:7});
  assert.equal(calls.length,1);
  assert.equal(calls[0].table,'editorial_publications');
  assert.ok(calls[0].filters.some(([k,v]:any[])=>k==='issue_version'&&v===7));
  assert.deepEqual(result.source.articles.map((a:any)=>a.id),['published-article']);
  assert.ok(result.source.articles[0].excerpt.length<=420);
  assert.ok(!('body' in result.source.articles[0]));
});
Deno.test('saving newsletter selection resolves text server-side and guards the target version',async()=>{
  const {db,calls}=database([newsletterIssue,sourcePublication,{...newsletterIssue,version:4}]);
  await handleEditorial(db,'user',{action:'editorial_save_newsletter_selection',issueId:'newsletter',version:3,sourceIssueId:sourcePublication.issue_id,sourceVersion:7,articleIds:['published-article'],newsletter_selection:{articles:[{excerpt:'INJECTED'}]}});
  assert.equal(calls[2].table,'editorial_issues');
  assert.deepEqual(calls[2].filters,[['id','newsletter'],['version',3]]);
  assert.equal(calls[2].update.newsletter_selection.issue_version,7);
  assert.match(calls[2].update.newsletter_selection.articles[0].excerpt,/Veröffentlichter Text/);
  assert.doesNotMatch(JSON.stringify(calls[2].update),/INJECTED/);
});
Deno.test('newsletter selection rejects unavailable publications, invalid articles, wrong kinds and conflicting writes',async()=>{
  const request={action:'editorial_save_newsletter_selection',issueId:'newsletter',version:3,sourceIssueId:sourcePublication.issue_id,sourceVersion:7,articleIds:['published-article']};
  for(const [replies,patch] of [
    [[{...newsletterIssue,kind:'stadium'}],{}],
    [[{...newsletterIssue,version:4}],{}],
    [[newsletterIssue],{sourceVersion:undefined}],
    [[newsletterIssue,null],{}],
    [[newsletterIssue,sourcePublication],{articleIds:['draft']}],
    [[newsletterIssue,sourcePublication],{articleIds:['published-article','published-article']}],
    [[newsletterIssue,sourcePublication,null],{}],
  ] as any[]) await assert.rejects(()=>handleEditorial(database(replies).db,'user',{...request,...patch}));
  const {db,calls}=database([newsletterIssue,{...newsletterIssue,version:4}]);
  await handleEditorial(db,'user',{...request,sourceIssueId:null,articleIds:[]});
  assert.equal(calls[1].update.newsletter_selection,null);
});

Deno.test('free article portraits do not turn pictured people into the article author',async()=>{
 const {db,calls}=database([issue,current,[{id:'member',display_name:'Abgebildete Person',roles:[]}],{...current,version:3}]);
 await handleEditorial(db,'user',{...request,body:'Alt',title:'Artikel',author:'Redaktion',person_ids:['member']});
 assert.equal(calls[3].update.author,'Redaktion');
 assert.equal(calls[3].update.people_snapshot[0].name,'Abgebildete Person');
});

Deno.test('newsletter draft previews stay private and public portrait copies require a fully approved export',async()=>{
 const photo={name:'Anna',role:'Vorstand',photo_path:'issue/frozen.png'};
 const draft={kind:'newsletter',articles:[{title:'Beitrag',body:'Unser Text',status:'review',people:[photo]}]};
 const request={action:'editorial_preview_issue',issueId:'issue',version:1,forExport:true};
 const calendar={sourceUrl:'https://bsvnordstern.de/verein/termine/',complete:true,events:[]};
 const setup=(snapshot:any,preview=false)=>database([{id:'issue',kind:'newsletter',version:1,newsletter_calendar:calendar,advertising:{newsletterSponsors:{general:[],youth:[]}}},...(preview?[[]]:[]),[],{},...(preview?[[]]:[]), {version:2},snapshot]);
 let copies=0,signs=0;
 const storage={from:(bucket:string)=>({copy:async()=>{copies++;return {error:null};},getPublicUrl:()=>({data:{publicUrl:'https://example.org/public/frozen.png'}}),createSignedUrl:async()=>{signs++;return {data:{signedUrl:'https://example.org/sign/frozen.png?token=private'},error:null};}})};
 const blocked=setup(draft);(blocked.db as any).storage=storage;
 await assert.rejects(()=>handleEditorial(blocked.db,'actor',request),/alle Newsletter-Beiträge/);
 assert.equal(copies,0);
 const preview=setup(draft,true);(preview.db as any).storage=storage;
 const oldFetch=globalThis.fetch;
 let privatePreview:any;
 try {
  globalThis.fetch=async()=>new Response('<main><div class="calendar-content"><div class="empty">Momentan sind keine kommenden Termine eingetragen.</div></div></main>');
  privatePreview=await handleEditorial(preview.db,'actor',{...request,forExport:false});
 } finally {globalThis.fetch=oldFetch;}
 assert.equal(copies,0);assert.equal(signs,1);assert.ok(privatePreview.snapshot.articles[0].people[0].photo_url.includes('token=private'));
 const ready=setup({...draft,articles:[{...draft.articles[0],status:'ready'}]});(ready.db as any).storage=storage;
 const exported=await handleEditorial(ready.db,'actor',request);
 assert.equal(copies,1);assert.equal(exported.snapshot.articles[0].people[0].photo_url,'https://example.org/public/frozen.png');
 assert.deepEqual(ready.calls.find(call=>call.update?.newsletter_calendar).update.newsletter_calendar,calendar);
 const missing=database([{id:'issue',kind:'newsletter',version:1},[],{}]);
 await assert.rejects(()=>handleEditorial(missing.db,'actor',request),/Vorschau mit den Vereinsterminen/);
});

Deno.test('newsletter dispatch validates the exact confirmation before any database change',async()=>{
 for(const confirmation of ['', 'freigabe','FREIGABE ']){
  const {db,calls}=database([]);
  await assert.rejects(handleEditorial(db,'actor',{action:'editorial_approve_newsletter',issueId:'newsletter',version:7,confirmation}),/FREIGABE/);
  assert.equal(calls.length,0);
 }
 const cancelled=database([{delivery:{status:'cancelled'}}]);
 await handleEditorial(cancelled.db,'actor',{action:'editorial_cancel_newsletter',issueId:'newsletter',version:7,actor:'spoofed'});
 assert.deepEqual(cancelled.calls,[{rpc:'newsletter_delivery_request',args:{actor:'actor',payload:{action:'cancel',issueId:'newsletter',version:7}}}]);
});
Deno.test('newsletter approval freezes server-rendered mail after versioned preparation and never calls Resend',async()=>{
 const previous=Deno.env.get('RESEND_API_KEY');Deno.env.set('RESEND_API_KEY','local-test-only');
 try{
  const snapshot={id:'newsletter',version:7,kind:'newsletter',title:'Approved edition',newsletter_settings:{stadiumIssue:'10000000-0000-4000-8000-000000000001'},publishes_on:'2030-07-01',articles:[{id:'article',title:'News',status:'ready',body:'The approved body'}]};
  const prepared={snapshot,recipient:NEWSLETTER_EDITORS[0],additional_recipients:NEWSLETTER_EDITORS.slice(1),scheduledAt:'2030-07-01T16:00:00Z'};
  const stale=database([]);
  await assert.rejects(handleEditorial(stale.db,'actor',{action:'editorial_approve_newsletter',issueId:'newsletter',version:7,confirmation:'FREIGABE',expectedRecipients:NEWSLETTER_EDITORS}),/Abonnenten/);
  await assert.rejects(handleEditorial(stale.db,'actor',{action:'editorial_approve_newsletter',issueId:'newsletter',version:7,confirmation:'FREIGABE',audience:'subscribers',expectedRecipients:[prepared.recipient]}),/Abonnenten/);
  assert.equal(stale.calls.length,0);
  const {db,calls}=database([prepared,[],{delivery:{status:'scheduled'}}]);
  const r=await handleEditorial(db,'actor',{action:'editorial_approve_newsletter',issueId:'newsletter',version:7,confirmation:'FREIGABE',audience:'subscribers',expectedRecipients:NEWSLETTER_EDITORS,to:['bad@example.com'],html:'INJECTED',actor:'spoofed'},{loadStadiumCover:async(slug='')=>{assert.equal(slug,'10000000-0000-4000-8000-000000000001');return {id:slug,slug,version:3,photo_url:'https://suite.bsvnordstern.de/covers/10000000-0000-4000-8000-000000000001.jpg',url:'https://suite.bsvnordstern.de/stadionheft/10000000-0000-4000-8000-000000000001?version=3',title:'Ausgabe 3'};}});
  assert.equal(r.delivery.status,'scheduled');assert.equal(calls[0].args.actor,'actor');assert.equal(calls[0].args.payload.action,'prepare');
  assert.equal(calls[2].args.payload.action,'approve');assert.equal(calls[2].args.payload.version,7);
  assert.deepEqual(calls[2].args.payload.expectedAdditionalRecipients,NEWSLETTER_EDITORS.slice(1));
  const mail=calls[2].args.payload.email;
  assert.match(mail.html,/The approved body/);assert.doesNotMatch(mail.html,/INJECTED|abmelden\?vorschau=1/);assert.match(mail.html,/\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);
  assert.ok(mail.html.includes('10000000-0000-4000-8000-000000000001.jpg'));
  assert.match(mail.text,/\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);assert.equal(mail.to,undefined);assert.equal(mail.bcc,undefined);
 }finally{if(previous===undefined)Deno.env.delete('RESEND_API_KEY');else Deno.env.set('RESEND_API_KEY',previous);}
});

Deno.test('send-now confirmation is required before any work; a scheduled frozen edition is handed off immediately',async()=>{
 const {handleNewsletterDelivery}=await import('../supabase/functions/social-media-admin-api/newsletter-delivery.ts');
 const denied=database([]);
 await assert.rejects(handleEditorial(denied.db,'actor',{action:'editorial_send_newsletter_now',issueId:'newsletter',version:7,confirmation:'FREIGABE'}),/VERSENDEN/);
 assert.equal(denied.calls.length,0);
 const old=Deno.env.get('RESEND_API_KEY');Deno.env.set('RESEND_API_KEY','local-test-only');
 try{
  const {db,calls}=database([{reuseDelivery:true,recipient:NEWSLETTER_EDITORS[0],additional_recipients:NEWSLETTER_EDITORS.slice(1)}, {delivery:{id:'delivery',status:'scheduled'}}, {delivery:{id:'delivery',status:'sent',provider_id:'test-provider'}}]);
  let handedOff=false;
  const result=await handleNewsletterDelivery(db,'actor',{action:'editorial_send_newsletter_now',issueId:'newsletter',version:7,confirmation:'VERSENDEN',audience:'subscribers',expectedRecipients:NEWSLETTER_EDITORS,to:'wrong@example.com'},{deliver:async(actualDb:any,options:any)=>{assert.equal(actualDb,db);assert.equal(options.deliveryId,'delivery');handedOff=true;return {configured:true,sent:1};}});
  assert.equal(handedOff,true);assert.equal(result.delivery.status,'sent');
  assert.deepEqual(calls.map(c=>c.args.payload.action),['prepare_now','send_now','status']);
  assert.equal(calls[1].args.payload.email,undefined);assert.equal(calls[1].args.actor,'actor');
 }finally{if(old===undefined)Deno.env.delete('RESEND_API_KEY');else Deno.env.set('RESEND_API_KEY',old);}
});

Deno.test('overdue FREIGABE returns a cancellable countdown before creating any job and hands off only on completion',async()=>{
 const {handleNewsletterDelivery}=await import('../supabase/functions/social-media-admin-api/newsletter-delivery.ts');
 const old=Deno.env.get('RESEND_API_KEY');Deno.env.set('RESEND_API_KEY','local-test-only');
 try{
  const args={action:'editorial_approve_newsletter',issueId:'newsletter',version:7,confirmation:'FREIGABE',audience:'subscribers',expectedRecipients:NEWSLETTER_EDITORS};
  const started={countdownStartedAt:'2026-12-20T12:15:00Z'};
  const snapshot={id:'newsletter',version:7,kind:'newsletter',title:'Late edition',publishes_on:'2026-12-20',articles:[{id:'a',title:'A',status:'ready',body:'Hello'}]};
  const prepared={snapshot,recipient:NEWSLETTER_EDITORS[0],additional_recipients:NEWSLETTER_EDITORS.slice(1)};
  const {db,calls}=database([started,prepared,[],{delivery:{id:'confirmed'}},{delivery:{status:'sent'}}]);
  const ids:string[]=[];
  const options={loadStadiumCover:async()=>null,deliver:async(_db:any,options:any)=>{ids.push(options.deliveryId);return {configured:true,sent:1}}};
  assert.deepEqual(await handleNewsletterDelivery(db,'actor',args,options),started);
  assert.equal(calls.length,1);assert.deepEqual(ids,[]);
  await handleNewsletterDelivery(db,'actor',{...args,...started},options);
  assert.deepEqual(ids,['confirmed']);
  assert.equal(calls[3].args.payload.countdownStartedAt,started.countdownStartedAt);
  assert.equal(calls[3].args.payload.action,'approve');
 }finally{if(old===undefined)Deno.env.delete('RESEND_API_KEY');else Deno.env.set('RESEND_API_KEY',old);}
});

Deno.test('changing a subtitle preserves the original body but requires a fresh approval',async()=>{
  const ready={...current,title:'Bericht',subtitle:'Bisher',status:'ready',author:'',department_id:null};
  const save={...request,body:ready.body,subtitle:'  Neu  ',status:'review'};
  const {db,calls}=database([issue,ready,{...ready,subtitle:'Neu',status:'review'}]);
  const result=await handleEditorial(db,'actor',save);
  assert.equal(result.rewritten,false);
  assert.equal(calls[2].update.subtitle,'Neu');
  assert.equal(calls[2].update.original_body,'Original');
  assert.equal(calls[2].update.status,'review');
  await assert.rejects(handleEditorial(database([issue,ready]).db,'actor',{...save,status:'ready'}),/freigeben/);
  for(const subtitle of ['x'.repeat(241),'Mehrere\nZeilen',42]){
    await assert.rejects(handleEditorial(database([issue,ready]).db,'actor',{...save,subtitle}),/Untertitel/);
  }
  const cleared=database([issue,ready,ready]);
  await handleEditorial(cleared.db,'actor',{...save,subtitle:''});
  assert.equal(cleared.calls[2].update.subtitle,'');
});

Deno.test('an imported article accepts a newsletter subtitle without changing its published text',async()=>{
  const {db,calls}=database([newsletterIssue,sourcePublication,{...newsletterIssue,version:4}]);
  await handleEditorial(db,'user',{action:'editorial_save_newsletter_selection',issueId:'newsletter',version:3,
    sourceIssueId:sourcePublication.issue_id,sourceVersion:7,articleIds:['published-article'],subtitles:{'published-article':' Für die Post '}});
  const saved=calls[2].update.newsletter_selection.articles[0];
  assert.equal(saved.subtitle,'Für die Post');
  assert.equal(saved.title,'Öffentlicher Beitrag');
  assert.ok(!('body' in saved));
});

Deno.test('article formatting is validated, retained on legacy saves and invalidates approval without a rewrite',async()=>{
  const ready={...current,title:'Bericht',status:'ready',author:'',department_id:null,body_format:[[0,3,'i']]};
  const save={...request,body:ready.body,status:'review',body_format:[[0,3,'bu']]};
  const {db,calls}=database([issue,ready,{...ready,body_format:save.body_format,status:'review'}]);
  const result=await handleEditorial(db,'actor',save);
  assert.equal(result.rewritten,false);
  assert.deepEqual(calls[2].update.body_format,save.body_format);
  assert.equal(calls[2].update.original_body,'Original');
  assert.equal(calls[2].update.status,'review');
  await assert.rejects(handleEditorial(database([issue,ready]).db,'actor',{...save,status:'ready'}),/freigeben/);
  await assert.rejects(handleEditorial(database([issue,ready]).db,'actor',{...save,body_format:[[0,3,'html']]}),/formatierung/);
  const legacy=database([issue,ready,ready]);
  await handleEditorial(legacy.db,'actor',{...save,body_format:undefined});
  assert.deepEqual(legacy.calls[2].update.body_format,ready.body_format);
});

Deno.test('newsletter calendar picker includes all published dates and only saves validated references',async()=>{
  const event={...centralEvent,date:'2020-05-01',end_date:'2020-05-01'};
  const list=database([[event]]);
  const response=await handleEditorial(list.db,'actor',{action:'editorial_events',calendarOnly:true});
  assert.equal(response.events[0].source_id,event.id);
  assert.equal(response.events[0].event_type,'tournament');
  assert.equal(response.events[0].description,undefined);
  assert.ok(list.calls[0].filters.some(([key,value]:any[])=>key==='status'&&value==='published'));
  const edition={kind:'newsletter',id:'issue',title:'Termine',publishes_on:'2026-11-20',version:4};
  const settings={...newsletterDefaults(edition),eventForecastEnabled:false,selectedEventIds:[event.id]};
  const request={action:'editorial_save_newsletter_settings',issueId:edition.id,version:4,settings};
  const save=database([edition,[event],edition]);
  await handleEditorial(save.db,'actor',request);
  assert.deepEqual(save.calls[2].update.newsletter_settings.selectedEventIds,[event.id]);
  const cancelled=database([edition,[]]);
  await assert.rejects(handleEditorial(cancelled.db,'actor',request),/nicht mehr veröffentlicht/);
  assert.ok(cancelled.calls.every(call=>!call.update));
});
