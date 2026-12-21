import {editorialFormat} from '/editorial-format.mjs';
import {newsletterBannerSettings} from '/newsletter-banners.mjs';
import {SUITE_BRAND_PALETTES} from '/suite-brand.mjs';
import {clubEventsPreviewApi,previewClubCalendar} from '/preview-club-events.mjs';
import {newsletterStadiumArchive,selectNewsletterStadiumCover} from '/newsletter-stadium-cover.mjs';
import {trainerFinancePreviewApi} from '/preview-trainer-finances.mjs';
import {contractPortalPreviewApi} from '/preview-trainer-contract-portal.mjs';
import {trainerContractsPreviewApi} from '/preview-trainer-contracts.mjs';
import {compensationPreviewApi} from '/preview-trainer-compensation.mjs';
import {resourcePreviewApi} from '/preview-resources.mjs';
import {previewClubCrests,previewClubCrestAction} from '/preview-club-crests.mjs';
import {hallTrainingPreviewApi} from '/preview-hall-training.mjs';
import {editorialContactDirectory} from '/editorial-contacts.mjs';
import {employeePreviewApi} from '/preview-employee-management.mjs';
import {previewSuiteActivity} from '/preview-suite-activity.mjs';
import {trainerPreviewApi,trainerPersonalPreviewApi} from '/preview-trainer-management.mjs';
import {previewSuiteMembers,previewSuiteProfile,previewSuiteRoles,previewSuiteBrand,previewSuiteMutation,previewSetBrand} from '/preview-suite-users.mjs';
import { refereePreviewApi } from '/preview-referees.mjs';
import { cashbookPreviewApi,cashbookPreviewAdmin,cashbookPreviewMembers } from '/preview-cashbook.mjs';
import { newsletterCalendarSnapshot, normalizeNewsletterSettings, newsletterSource, newsletterSelection, newsletterArticles, normalizeNewsletterArticleOrder, normalizeNewsletterLayoutOrder, newsletterLayout, newsletterLayoutVisibility } from '/newsletter.mjs';
import { newsletterLayoutHidden, newsletterVisibleSnapshot } from '/newsletter-visibility.mjs';
import {validateNewsletterApproval,validateNewsletterSendNow} from '/newsletter-delivery.mjs';
import {NEWSLETTER_EDITORS} from '/newsletter-recipients.mjs';
const previewRecipients={audience:'subscribers',recipient:NEWSLETTER_EDITORS[0],additional_recipients:NEWSLETTER_EDITORS.slice(1)};
import { newsletterExample } from '/newsletter-example.mjs';
import {prepareStadiumCalendar} from '/stadium-calendar.mjs';
import {saveStadiumLayoutSettings, stadiumBlockHidden, stadiumVisibleArticles} from '/stadium-layout.mjs';
import { previewTeamPhotos } from '/preview-team-photos.mjs';
import { previewPeople } from '/preview-people.mjs';
import { selectEditorialPeople } from '/editorial-people.mjs';
import {
  editorialReleaseState,
  editorialPublicSnapshot,
  normalizeEditorialEvent,
  decodeEditorialCover,
  normalizeEditorialGalleries,
  editorialSubtitle,
  normalizeEditorialCoverSettings,
  editorialCoverTemplate,
  applyEditorialCoverTemplate,
} from "/editorial-publication.mjs";
import { previewSports } from '/preview-sports.mjs';
import { editorialSportsBody } from '/editorial-sports-format.mjs';
import { previewNewsletterSponsors } from '/preview-newsletter-sponsors.mjs';
import { previewAdvertising } from '/preview-sponsors.mjs';
function withPreviewAdvertisements(snapshot) {
  if (!snapshot.advertising) return snapshot;
  return { ...snapshot, advertising: { ...snapshot.advertising, ads: snapshot.advertising.ads.map(ad => ({ ...ad, asset: new URL(ad.asset, location.origin).href })) } };
}
// Loaded only by the local preview server; never included in the production build.
import {
  editorialSeeds,
  editorialTeamProfile,
  normalizeEditorialIssue,
  ARTICLE_STATUSES,
  editorialCanDeleteArticle,
} from "/editorial-model.mjs";
const storageKey = "bsv-editorial-local-preview-v1";
const teams = previewSports.map(item => item.team);
const legacyPeople = previewPeople.map(person => ({ ...person, photo_url: person.photo_url ? new URL(person.photo_url, location.origin).href : null, teams: person.teams.map(team => ({ ...team, team_id: teams.find(t => t.slug === team.team_slug)?.id })) }));
let people = legacyPeople;
const departments = [
  { id: "demo-fussball", label: "Fußballabteilung" },
  { id: "demo-jugend", label: "Jugendabteilung", audience_group:"youth_department" },
  { id: "demo-turnen", label: "Turnen" },
];
async function localEditorialPeople() {
  const [staff,trainers] = await Promise.all([employeePreviewApi({action:'list'}),trainerPreviewApi({action:'list'})]);
  const names = new Set([...legacyPeople.map(person => person.display_name),...staff.people.filter(person => person.active !== false).map(person => person.name)]);
  return [...names].flatMap(name => {
    const legacy = legacyPeople.find(person => person.display_name === name);
    const employee = staff.people.find(person => person.name === name);
    if (employee?.active === false) return [];
    const trainer = trainers.people.find(person => person.name === name);
    const assignments = staff.assignments.filter(assignment => assignment.personId === employee?.id);
    const rolePhotos = assignments.map(assignment => ({role:assignment.roleLabel,group:assignment.groupKey,photo_source:{url:assignment.photo_url || null}}));
    const photo = trainer?.photo_url || assignments.find(assignment => assignment.photo_url)?.photo_url || legacy?.photo_url || null;
    return [{id:legacy?.id || employee.id,display_name:name,active:true,
      roles:[...new Set([...(legacy?.roles || []).filter(role => !/vorstand|vorsitz|jugendleit/i.test(role)),...assignments.map(assignment => assignment.roleLabel)])],
      photo_url:photo,photo_source:{url:photo},role_photos:rolePhotos,
      teams:trainers.assignments.filter(assignment => assignment.personId === trainer?.id).flatMap(assignment => {
        const team = teams.find(team => team.slug === trainers.teams.find(team => team.id === assignment.teamId)?.slug);
        return team ? [{team_id:team.id,role:assignment.slot === 'trainer' ? 'Trainer' : assignment.slot.startsWith('co') ? 'Co-Trainer' : 'Betreuer',photo_source:{url:trainer.photo_url || photo}}] : [];
      }),
    }];
  });
}
function localSelectedPeople(article, ids) {
  return selectEditorialPeople(article,people,ids).map(person => {
    const url = person.photo_source?.url || person.photo_url;
    const origin = url?.startsWith('/images/') ? 'https://bsvnordstern.de' : location.origin;
    return {person_id:person.id,name:person.display_name,role:person.role,photo_url:url ? new URL(url,origin).href : null};
  });
}
async function localEditorialContacts() {
  const [staff,trainers] = await Promise.all([employeePreviewApi({action:'list'}),trainerPreviewApi({action:'list'})]);
  return editorialContactDirectory({
    assignments:staff.assignments.filter(assignment => !assignment.personId || staff.people.find(person => person.id === assignment.personId)?.active !== false).map(assignment => ({groupKey:assignment.groupKey,personId:assignment.personId,name:assignment.name,role:assignment.roleLabel})),
    teams:trainers.teams,
    trainerTeams:trainers.teams.map(team => ({path:team.website_path,coaches:trainers.assignments.filter(assignment => assignment.teamId === team.id && assignment.websiteVisible).flatMap(assignment => {
      const person=trainers.people.find(person => person.id === assignment.personId && person.active !== false);
      return person ? [{name:person.website_name || person.name,role:assignment.websiteRole || (assignment.slot === 'trainer' ? 'Trainer' : assignment.slot.startsWith('co') ? 'Co-Trainer' : 'Betreuer')}] : [];
    })})),
  });
}
function localTeamPhoto(team) {
  let managed;
  try { managed = JSON.parse(localStorage.getItem('bsv-trainer-management-preview-v2') || 'null')?.teams.find(item => item.slug === team.slug); } catch {}
  if (managed?.photoManaged) return managed.photo_url ? {photo_url:managed.photo_url,alt:`Mannschaftsbild ${team.name}`} : null;
  const photo = previewTeamPhotos[team.slug];
  return photo ? {...photo,photo_url:new URL(photo.photo_url,location.origin).href} : null;
}
function localTeamPhotoLibrary() {
  return teams.flatMap(team => { const photo = localTeamPhoto(team); return photo ? [{team_id:team.id,name:team.name,slug:team.slug,photo_url:photo.photo_url,preview_url:photo.photo_url}] : []; });
}
function day(offset) {
  const now = new Date();
  now.setDate(now.getDate() + offset);
  return now.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
}
function article(seed, issueId) {
  return {
    ...seed,
    id: crypto.randomUUID(),
    issue_id: issueId,
    author: "",
    department_id: null,
    body: "",
    original_body: "",
    status: "draft",
    version: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}
function initialData() {
  const issue = {
    id: "demo-stadium",
    title: "Nordstern · Heimspielausgabe (Beispiel)",
    kind: "stadium",
    starts_on: day(-3),
    closes_on: day(3),
    publishes_on: day(7),
    version: 1,
  };
  const newsletter = {
    id: "demo-newsletter",
    title: "Neues aus dem Verein (Beispiel)",
    kind: "newsletter",
    starts_on: day(1),
    closes_on: day(8),
    publishes_on: day(10),
    version: 1,
  };
  const articles = editorialSeeds("stadium", teams).map((seed) =>
    article(seed, issue.id),
  );
  articles[0] = {
    ...articles[0],
    author: "Vorstandschaft (Beispiel)",
    status: "review",
    body: "Liebe Mitglieder, liebe Gäste,\n\nherzlich willkommen beim BSV Nordstern! Dieses Grußwort ist ein Beispiel für unsere neue Redaktionsoberfläche. Hier können wir gemeinsam Beiträge vorbereiten und die nächste Ausgabe planen.\n\nWir wünschen euch viel Freude beim Lesen.",
    original_body: "Herzlich willkommen! Dieses Grußwort ist ein Beispiel.",
  };
  articles.push({
    ...article(
      { title: "Ein Blick ins Vereinsleben", kind: "free", position: 0 },
      newsletter.id,
    ),
    department_id: "demo-jugend",
    body: "Hier finden Neuigkeiten aus der Jugendabteilung ihren Platz.",
  });
  return {
    issues: [issue, newsletter],
    articles,
    revisions: articles.map((a) => ({
      article_id: a.id,
      version: a.version,
      created_at: a.updated_at,
      snapshot: structuredClone(a),
    })),
  };
}
function load() {
  const stored = localStorage.getItem(storageKey);
  const state = stored ? JSON.parse(stored) : initialData();
  state.publications ||= [];
  let upgraded = false;
  for (const issue of state.issues.filter(issue => issue.kind === 'stadium')) {
    const missing = editorialSeeds('stadium', teams).filter(seed => seed.kind === 'coach' && /^(herren|frauen)-[12]$/.test(teams.find(team => team.id === seed.team_id)?.slug || '') && !state.articles.some(saved => saved.issue_id === issue.id && (saved.template_key === seed.template_key || saved.kind === 'coach' && saved.team_id === seed.team_id)));
    for (const seed of missing) {
      const saved = article(seed, issue.id);
      state.articles.push(saved);
      revision(state, saved);
      upgraded = true;
    }
  }
  for (const saved of state.articles) {
    const team = teams.find(team => team.id === saved.team_id);
    if (saved.kind !== 'sports' || !team || !editorialTeamProfile(team).automaticSports || saved.automatic_sports) continue;
    saved.automatic_sports = true;
    const snapshot = saved.source_snapshot;
    if (snapshot?.lastMatches && saved.body === editorialSportsBody(team, snapshot)) {
      snapshot.compact = editorialTeamProfile(team).compact;
      saved.body = editorialSportsBody(team, snapshot);
      saved.original_body = saved.body;
      snapshot.generatedBody = saved.body;
      snapshot.autoApprovalEligible = Boolean(snapshot.matchesUrl) && (Boolean(snapshot.table) || (snapshot.warning || '').includes('keine Verbandstabelle hinterlegt'));
      saved.status = snapshot.autoApprovalEligible ? 'ready' : 'draft';
    } else saved.status = 'draft';
    saved.approved_by = null;
    saved.approved_at = saved.status === 'ready' ? new Date().toISOString() : null;
    saved.version++;
    revision(state, saved);
    upgraded = true;
  }
  for (const saved of state.articles.filter(a=>a.kind==='sports' && a.source_snapshot && a.source_snapshot.teamPhoto === undefined)) {
    const team=teams.find(team=>team.id===saved.team_id), photo=previewTeamPhotos[team?.slug];
    saved.source_snapshot.teamPhoto=photo ? {...photo,photo_url:new URL(photo.photo_url,location.origin).href} : null;
    if(photo){if(!saved.automatic_sports){saved.status='review';saved.approved_by=null;saved.approved_at=null;}saved.version++;revision(state,saved);}
    upgraded=true;
  }
  const obsolete = state.articles.filter(saved => saved.kind === 'coach' && !/^(herren|frauen)-[12]$/.test(teams.find(team=>team.id===saved.team_id)?.slug || ''));
  for (const saved of obsolete) {
    const hasText = saved.body.trim() || saved.original_body.trim() || state.revisions.some(revision=>revision.article_id===saved.id && (revision.snapshot.body?.trim() || revision.snapshot.original_body?.trim()));
    if(hasText){if(saved.status==='waived')saved.status='draft';saved.kind='free';saved.template_key=null;saved.position=1000;saved.version++;revision(state,saved);}
    else {state.articles=state.articles.filter(a=>a.id!==saved.id);state.revisions=state.revisions.filter(r=>r.article_id!==saved.id);touch(state,saved.issue_id);}
    upgraded=true;
  }
  if (!state.newsletterSourceExampleAdded) {
    const issue = {id:'10000000-0000-4000-8000-000000000001',title:'Nordstern · Vereinsleben (Beispiel)',kind:'stadium',starts_on:day(-14),closes_on:day(-10),publishes_on:day(-7),version:1,published_version:1,published_at:new Date().toISOString(),cover_url:new URL('/preview-team-photos/herren-1.jpg',location.origin).href};
    const examples = [
      ['Gemeinsam auf und neben dem Platz', 'Vorstandschaft (Beispiel)', 'Ein Verein lebt von den Menschen, die ihn jeden Tag mitgestalten. Beim BSV Nordstern treffen auf dem Sportplatz viele Generationen zusammen. Ob beim Training, am Spielfeldrand oder bei der Vorbereitung eines Heimspiels: Überall bringen Mitglieder ihre Zeit und ihre Ideen ein. Besonders freuen wir uns über die vielen helfenden Hände, die unsere Jugendmannschaften begleiten und Veranstaltungen möglich machen. Dieser Zusammenhalt ist die Grundlage für alles, was wir gemeinsam erreichen. Im kommenden Monat wollen wir weitere Gelegenheiten schaffen, bei denen sich neue und langjährige Mitglieder kennenlernen. Alle sind herzlich eingeladen, sich einzubringen und das Vereinsleben aktiv mitzugestalten.'],
      ['Ein Tag für unsere Jugend', 'Jugendabteilung (Beispiel)', 'Unsere Jugendmannschaften haben einen gemeinsamen Trainingstag erlebt. Kleine Spiele, neue Übungen und viele Begegnungen sorgten für einen abwechslungsreichen Nachmittag. Die älteren Spielerinnen und Spieler unterstützten die Jüngeren an den verschiedenen Stationen. Neben dem sportlichen Programm blieb viel Zeit, um miteinander zu sprechen und neue Freundschaften zu schließen. Beim gemeinsamen Abschluss waren sich alle einig: Diesen Tag möchten wir wiederholen. Ein herzliches Dankeschön geht an die Trainerteams und die Familien, die bei der Organisation, Verpflegung und Betreuung geholfen haben. Die nächsten Termine und weitere Berichte findet ihr in unserem Stadionheft.'],
    ].map(([title,author,body],index)=>({...article({title,kind:'free',position:index},issue.id),id:`10000000-0000-4000-8000-00000000000${index+2}`,author,body,original_body:body,status:'ready'}));
    state.issues.push(issue);
    state.articles.push(...examples);
    state.publications.push({...editorialPublicSnapshot(issue,examples),published_at:issue.published_at,demo:true});
    state.newsletterSourceExampleAdded = true;
    upgraded = true;
  }
  if (!state.newsletterNovemberExampleAdded) {
    const {articles:copy,...fields} = structuredClone(newsletterExample);
    const issue = {...fields,id:crypto.randomUUID(),version:1};
    const examples = copy.map((item,position) => ({...article({title:item.title,kind:'free',position},issue.id),body:item.body,original_body:item.body,status:'review',author:'Nordstern-Redaktion (Beispiel)'}));
    state.issues.unshift(issue);
    state.articles.push(...examples);
    examples.forEach(saved => revision(state,saved));
    state.newsletterNovemberExampleAdded = true;
    upgraded = true;
  }
  if (!state.newsletterFollowupExampleAdded) {
    const sentAt=new Date(Date.now()-86400000).toISOString();
    const title='Nordstern Post · Nachversand (Beispiel)';
    const issue={id:'demo-followup',title,kind:'newsletter',version:1,previewed_version:1,published_version:1,
      brand_settings:{color_scheme:SUITE_BRAND_PALETTES.find(p=>p.key==='bsv_white').colors,theme_key:'winter'},
      starts_on:day(-8),closes_on:day(-2),publishes_on:day(-1),published_at:sentAt,
      newsletter_delivery:{...previewRecipients,id:crypto.randomUUID(),issue_version:1,subject:title,send_mode:'immediate',
        status:'sent',sent_at:sentAt,subscriber_count:125,provider_id:'VORSCHAU-ERSTVERSAND'}};
    const example={...article({title:'Aus dem Vereinsleben',kind:'free',position:0},issue.id),status:'ready',body:'Eine Beispielausgabe für den Nachversand.'};
    newsletterPreviewEvent(issue,'Lokale Vorschau · keine E-Mail versendet.');
    issue.newsletter_log[0].created_at=sentAt;
    state.issues.push(issue);
    state.articles.push(example);
    state.publications.push({...editorialPublicSnapshot(issue,[example]),published_at:sentAt,demo:true});
    state.newsletterFollowupExampleAdded=true;
    upgraded=true;
  }
  if (upgraded) localStorage.setItem(storageKey, JSON.stringify(state));
  return state;
}
function newsletterPreviewEvent(issue,detail=null){
 const d=issue.newsletter_delivery;if(!d)return;
 (issue.newsletter_log||=[]).push({id:crypto.randomUUID(),delivery_id:d.id,audience:d.audience,subscriber_count:d.subscriber_count,issue_version:d.issue_version,status:d.status,send_mode:d.send_mode||'scheduled',recipient:d.recipient,additional_recipients:d.additional_recipients,attempts:d.status==='scheduled'?0:1,provider_id:d.provider_id||null,detail,created_at:new Date().toISOString()});
}
function touch(state, issueId) {
  const issue = state.issues.find((i) => i.id === issueId);
  issue.version++;
  if(issue.newsletter_delivery?.status==='scheduled'){Object.assign(issue.newsletter_delivery,{status:'cancelled',last_error:'Ausgabe geändert. Vorschau und Freigabe erneut erforderlich.'});newsletterPreviewEvent(issue,issue.newsletter_delivery.last_error);}
}
function revision(state, saved) {
  touch(state, saved.issue_id);
  saved.updated_at = new Date().toISOString();
  state.revisions.push({
    article_id: saved.id,
    version: saved.version,
    created_at: saved.updated_at,
    snapshot: structuredClone(saved),
  });
}
function findArticle(state, id, version) {
  const saved = state.articles.find((a) => a.id === id);
  if (!saved) throw new Error("Beitrag nicht gefunden.");
  if (version !== undefined && saved.version !== version)
    throw new Error(
      "Der Beitrag wurde zwischenzeitlich geändert. Bitte neu öffnen.",
    );
  return saved;
}
const previewNames={trainer:'mustm',kasse:'kassw',jugend:'beisj',admin:'admin',editorial:'editorial'};
const previewPasswordKey='bsv-suite-preview-passwords-v1';
function previewPasswords() {
  try { return JSON.parse(sessionStorage.getItem(previewPasswordKey)||'{}'); } catch { return {}; }
}
const requestedPersona=new URLSearchParams(location.search).get('previewUser');
let previewPersona=requestedPersona==='login'?null:(previewNames[requestedPersona]||sessionStorage.getItem('bsv-suite-preview-user')||'editorial');
const previewAreas=()=>previewPersona?previewSuiteProfile(previewPersona).accessAreas:[];
export async function suitePreviewLogin(identity,password) {
  if(password!==(previewPasswords()[identity]||'bsv1956')||!Object.values(previewNames).includes(identity))throw new Error('Vorschau: Benutzername oder Passwort stimmt nicht. Das Startpasswort ist bsv1956, sofern du es unter Profil noch nicht geändert hast.');
  previewPersona=identity;sessionStorage.setItem('bsv-suite-preview-user',identity);if(requestedPersona==='login'){const url=new URL(location.href);url.searchParams.delete('previewUser');history.replaceState(null,'',url.pathname+url.search+url.hash);}
  return {access_token:'local-preview',refresh_token:'local-preview'};
}

function currentPreviewEvent(value){
  const event=previewClubCalendar().events.find(event=>event.source_id===value?.source_id);
  if(!event&&value?.source_kind==='club_event')throw new Error('Die Veranstaltung ist nicht mehr veröffentlicht. Bitte aus der Ausgabe entfernen.');
  return event;
}
function refreshPreviewEventArticles(state,issue,{strict=false}={}){
  if(issue.published_at)return;
  const stable=value=>JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
  for(const article of stadiumVisibleArticles(issue,state.articles.filter(article=>article.issue_id===issue.id&&article.kind==='event'&&article.event_snapshot?.source_id))){
    let event;try{event=currentPreviewEvent(article.event_snapshot);}catch(error){if(strict)throw error;continue;}if(!event)continue;
    const body=event.description||event.title;
    if(article.title===event.title&&article.body===body&&stable(article.event_snapshot)===stable(event))continue;
    Object.assign(article,{title:event.title,body,original_body:body,event_snapshot:event,status:'review',approved_at:null,approved_by:null,version:article.version+1});revision(state,article);
  }
}
export async function editorialPreviewApi(method = "GET", body = {}, query = {}) {
  if (method === 'GET' && query.bootstrap === '1') return {user:previewSuiteProfile(previewPersona),brandSettings:previewSuiteBrand(),testMode:true};
  if (method === "GET")
    return {
      user:previewSuiteProfile(previewPersona),suiteRoles:previewPersona==='admin'?previewSuiteRoles():[],brandSettings:previewSuiteBrand(),
      testMode: true,
      clubs:previewAreas().includes('club_crests')?previewClubCrests():[],
      members: previewPersona==='admin'?previewSuiteMembers():[],
      teamSettings:previewAreas().includes('corporate_identity')?teams.map(team=>({...team,competition:'Beispiel',family_key:'youth',color_source:'global',color_scheme:previewSuiteBrand().color_scheme,active:false,content_enabled:false,publishing_mode:'manual'})):[],
      teamColorGroups:previewAreas().includes('corporate_identity')?[{key:'youth',label:'Jugend',color_scheme:previewSuiteBrand().color_scheme}]:[],
    };
  if(['fetch_club_crest_source','reuse_club_crest','save_club_crest','approve_club_crest','reject_club_crest','discard_club_crest'].includes(body.action)){if(!previewAreas().includes('club_crests'))throw new Error('Keine Berechtigung für Wappen.');return previewClubCrestAction(body);}
  if(body.action==='suite_activity_list'){if(previewPersona!=='admin')throw new Error('Nur Super-Admins dürfen das Aktivitätsprotokoll ansehen.');return previewSuiteActivity(body,previewSuiteMembers());}
  if(['save_suite_role','save_suite_member','bulk_suite_users','create_team_member'].includes(body.action))return previewSuiteMutation(body,previewPersona);
  if(body.action==='save_bsv_standard'){if(!previewAreas().includes('corporate_identity'))throw new Error('Keine Berechtigung');return previewSetBrand(body.colorScheme,body.themeKey);}
  if(body.action?.startsWith('club_event_')){if(!previewAreas().includes('editorial'))throw new Error('Keine Berechtigung für Termine.');return clubEventsPreviewApi(body);}
  if(body.action?.startsWith('resource_'))return resourcePreviewApi(body,previewPersona);
  if(body.action?.startsWith('hall_'))return hallTrainingPreviewApi(body,previewPersona);
  if(body.action?.startsWith('employee_')){if(!previewAreas().includes('trainer_management'))throw new Error('Keine Berechtigung für Mitarbeiter.');const data=await employeePreviewApi(body);return body.action==='employee_list'?{...data,canViewPrivate:previewAreas().includes('trainer_contracts')}:data;}
  if(body.action?.startsWith('my_contract_'))return contractPortalPreviewApi(body,previewPersona,previewAreas().includes('trainer_contracts'));
  if(body.action?.startsWith('contract_')){if(!previewAreas().includes('trainer_contracts'))throw new Error('Keine Berechtigung für Trainerverträge.');return trainerContractsPreviewApi(body,previewPersona);}
  if(body.action?.startsWith('finance_')){if(!previewAreas().some(a=>['trainer_contracts','trainer_compensation'].includes(a)))throw new Error('Keine Berechtigung für Trainerfinanzen.');return trainerFinancePreviewApi(body,previewAreas().includes('trainer_contracts'));}
  if(body.action?.startsWith('salary_')){if(!previewAreas().includes('trainer_compensation'))throw new Error('Keine Berechtigung für Trainergehälter.');return compensationPreviewApi(body);}
  if(body.action?.startsWith('trainer_private_')){if(!previewAreas().includes('trainer_contracts'))throw new Error('Keine Berechtigung für Trainerverträge.');return trainerPersonalPreviewApi(body);}
  if(body.action?.startsWith('trainer_')){if(!previewAreas().includes('trainer_management'))throw new Error('Keine Berechtigung für die Trainerverwaltung.');const data=await trainerPreviewApi(body);return body.action==='trainer_list'?{...data,canViewPrivate:previewAreas().includes('trainer_contracts')}:data;}
  if (body.action?.startsWith('cashbook_')) {
    if(!previewAreas().includes('cashbook'))throw new Error('Kein Recht für das Kassenbuch.');
    if(['cashbook_list','cashbook_book','cashbook_media','cashbook_edit','cashbook_cancel','cashbook_mark_transferred','cashbook_confirm_received'].includes(body.action))return cashbookPreviewApi({...body,action:body.action.replace('cashbook_','')},previewPersona);
    if(previewPersona!=='admin')throw new Error('Nur der Super-Admin darf die Kasse verwalten.');
    return cashbookPreviewAdmin(body);
  }
  if (body.action?.startsWith('referee_')) return refereePreviewApi(body);
  const state = load();
  let result;
  switch (body.action) {
    case 'editorial_newsletter_recipient':
    case 'editorial_preview_newsletter_followup':
    case 'editorial_send_newsletter_followup': {
      const issue=state.issues.find(i=>i.id===body.issueId && i.kind==='newsletter');
      const delivery=issue?.newsletter_delivery;
      if (issue?.version!==body.version || delivery?.status!=='sent' || delivery.audience!=='subscribers') throw new Error('Bitte die versendete Ausgabe neu öffnen.');
      const count=delivery.followups?.length ? 0 : 3;
      if (body.action==='editorial_newsletter_recipient') {
        const address=body.address.trim().toLowerCase();
        return {status:address==='alt@example.org'?'sent':address==='neu@example.org' && !count?'followup':'unknown'};
      }
      const token='preview-'+delivery.id;
      if (body.action==='editorial_preview_newsletter_followup') {
        return {token,count,headerAdjusted:issue.id==='demo-followup',subject:delivery.subject||issue.title,issueVersion:delivery.issue_version,sentAt:delivery.sent_at};
      }
      if (!count || body.count!==count || body.token!==token || body.confirmation!=='NACHSENDEN' || body.audience!=='new_subscribers') {
        throw new Error('Bitte den Nachversand erneut prüfen und bestätigen.');
      }
      const now=new Date().toISOString();
      delivery.followups=[{id:crypto.randomUUID(),status:'sent',subscriber_count:count,sent_at:now,created_at:now,broadcast_id:'VORSCHAU-NACHVERSAND'}];
      result={status:'sent',count};
      break;
    }
    case 'editorial_approve_newsletter':
    case 'editorial_send_newsletter_now': {
      const manual=body.action==='editorial_send_newsletter_now';
      if(manual)validateNewsletterSendNow(body);else validateNewsletterApproval(body);
      if(body.audience!=='subscribers'||JSON.stringify(body.expectedRecipients)!==JSON.stringify(NEWSLETTER_EDITORS))throw new Error('Bitte die Redaktion prüfen.');
      const issue=state.issues.find(i=>i.id===body.issueId);
      if(!issue||issue.kind!=='newsletter'||issue.version!==body.version)throw new Error('Die Ausgabe wurde geändert. Bitte neu laden.');
      const release=editorialReleaseState(issue,state.articles.filter(a=>a.issue_id===issue.id));
      if(!release.ready||!release.reviewed)throw new Error('Bitte alle Beiträge freigeben und die aktuelle E-Mail-Vorschau prüfen.');
      if(issue.newsletter_delivery&&issue.newsletter_delivery.status!=='cancelled'&&!(manual&&issue.newsletter_delivery.status==='scheduled'))throw new Error('Für diese Ausgabe besteht bereits ein Versandauftrag.');
      const now=new Date().toISOString();
      if(!manual){
        const date=issue.publishes_on+'T'+(issue.newsletter_send_time||'18:00').slice(0,5)+':00';
        const offset=new Intl.DateTimeFormat('en',{timeZone:'Europe/Berlin',timeZoneName:'longOffset'}).formatToParts(new Date(date+'Z')).find(p=>p.type==='timeZoneName').value.slice(3);
        const scheduled_at=new Date(date+offset).toISOString();
        if(Date.parse(scheduled_at)>Date.now()){
          issue.newsletter_delivery={id:crypto.randomUUID(),issue_version:issue.version,status:'scheduled',send_mode:'scheduled',scheduled_at,...previewRecipients,approved_at:now};
          newsletterPreviewEvent(issue);
          result={delivery:issue.newsletter_delivery};break;
        }
        if(!body.countdownStartedAt)return {countdownStartedAt:now};
        const elapsed=Date.now()-Date.parse(body.countdownStartedAt);
        if(!(elapsed>=15000&&elapsed<=120000))throw new Error('Bitte die Freigabe erneut öffnen und den Countdown abwarten.');
      }
      const id=issue.newsletter_delivery?.status==='scheduled'?issue.newsletter_delivery.id:crypto.randomUUID();
      const target=issue.newsletter_delivery?.status==='scheduled'?issue.newsletter_delivery:previewRecipients;
      issue.newsletter_delivery={id,issue_version:issue.version,status:'scheduled',audience:'subscribers',send_mode:manual?'immediate':'scheduled',scheduled_at:now,recipient:target.recipient,additional_recipients:target.additional_recipients,approved_at:now};
      newsletterPreviewEvent(issue,'Lokale Vorschau · keine E-Mail versendet.');
      issue.newsletter_delivery.status='processing';newsletterPreviewEvent(issue);
      Object.assign(issue.newsletter_delivery,{status:'sent',sent_at:now,provider_id:'VORSCHAU-'+id,subject:issue.newsletter_settings?.subject||issue.title});
      newsletterPreviewEvent(issue,'Lokale Vorschau · keine E-Mail versendet.');
      issue.published_version=issue.version;issue.published_at=now;
      const frozen={...editorialPublicSnapshot(issue,state.articles.filter(a=>a.issue_id===issue.id),teams),brand:issue.brand_settings,demo:true,published_at:now};
      resolveLocalNewsletterArticles(state, frozen);
      if(!(state.publications||[]).some(s=>s.id===issue.id&&s.version===issue.version))(state.publications||=[]).push(frozen);
      result={delivery:issue.newsletter_delivery};break;
    }
    case 'editorial_cancel_newsletter': {
      const issue=state.issues.find(i=>i.id===body.issueId);
      if(!issue||issue.version!==body.version||issue.newsletter_delivery?.status!=='scheduled')throw new Error('Dieser Versand kann nicht mehr zurückgenommen werden.');
      Object.assign(issue.newsletter_delivery,{status:'cancelled',last_error:'Freigabe zurückgenommen.'});newsletterPreviewEvent(issue,issue.newsletter_delivery.last_error);
      result={delivery:issue.newsletter_delivery};break;
    }
    case 'editorial_complete_newsletter':
    case 'editorial_delete_stadium':
    case 'editorial_delete_newsletter': {
      const issue = state.issues.find(issue => issue.id === body.issueId);
      const stadium = body.action === 'editorial_delete_stadium';
      if (!issue || issue.kind !== (stadium ? 'stadium' : 'newsletter')) throw new Error(`Diese Aktion ist nur für ${stadium ? 'Stadionhefte' : 'Newsletter'} verfügbar.`);
      if (!Number.isInteger(body.version) || issue.version !== body.version) throw new Error('Die Ausgabe wurde zwischenzeitlich geändert. Bitte neu laden.');
      if (body.action !== 'editorial_complete_newsletter') {
        const ids = new Set(state.articles.filter(article => article.issue_id === issue.id).map(article => article.id));
        state.articles = state.articles.filter(article => article.issue_id !== issue.id);
        state.revisions = state.revisions.filter(revision => !ids.has(revision.article_id));
        state.publications = (state.publications || []).filter(snapshot => snapshot.id !== issue.id);
        state.issues = state.issues.filter(saved => saved.id !== issue.id);
        result = {removed:true};
      } else {
        throw new Error('Bitte den Newsletter über „Zum Versand freigeben“ mit FREIGABE bestätigen.');

      }
      break;
    }
    case 'editorial_newsletter_stadium_archive': {
      result={covers:localStadiumArchive(state)};
      break;
    }
    case 'editorial_newsletter_stadium_cover': {
      result={cover:localStadiumCover(state,body.stadiumIssue || '')};
      break;
    }
    case "editorial_newsletter_subscribers":
      return {count:128,checkedAt:new Date().toISOString(),demo:true};
    case "editorial_list":
      people = await localEditorialPeople();
      result = {
        issues: state.issues,
        teams,
        departments,
        people,
        rewriteAvailable: false,
        newsletterEditors:NEWSLETTER_EDITORS,
      };
      break;
    case "editorial_team_photos":
      result = {photos:localTeamPhotoLibrary()};
      break;
    case "editorial_articles": {
      const issue=state.issues.find(issue=>issue.id===body.issueId);refreshPreviewEventArticles(state,issue);
      result = {
        issue:body.includeBannerImages ? await localBannerImages(issue) : issue,
        articles: state.articles
          .filter((a) => a.issue_id === body.issueId)
          .sort((a, b) => a.position - b.position),
      };
      break;
    }
    case "editorial_save_issue": {
      const values = normalizeEditorialIssue(body);
      let stadiumIssue;
      if (values.kind === 'newsletter' && (!body.id || body.stadiumIssue !== undefined)) {
        stadiumIssue=localStadiumCover(state,body.stadiumIssue || '')?.id || '';
      }
      let issue = state.issues.find((i) => i.id === body.id);
      if (body.id && !issue) throw new Error("Ausgabe nicht gefunden.");
      if (issue) {
        if (issue.version !== body.version)
          throw new Error("Die Ausgabe wurde zwischenzeitlich geändert.");
        if (issue.kind !== values.kind)
          throw new Error("Die Ausgabeart kann nicht geändert werden.");
        Object.assign(issue, values, { version: issue.version + 1 });
        if (stadiumIssue !== undefined) issue.newsletter_settings={...issue.newsletter_settings,stadiumIssue};
        if(issue.newsletter_delivery?.status==='scheduled')Object.assign(issue.newsletter_delivery,{status:'cancelled',last_error:'Ausgabe geändert. Erneute Freigabe erforderlich.'});
      } else {
        issue = { ...values, id: crypto.randomUUID(), version: 1 };
        if (stadiumIssue !== undefined) issue.newsletter_settings={stadiumIssue};
        state.issues.push(issue);
        for (const seed of editorialSeeds(issue.kind, teams)) {
          const saved = article(seed, issue.id);
          state.articles.push(saved);
          revision(state, saved);
        }
        if (issue.kind === "stadium" && state.coverDefaults) issue.cover_settings = applyEditorialCoverTemplate(state.coverDefaults, state.articles.filter(a => a.issue_id === issue.id), teams);
      }
      result = { issue };
      break;
    }
    case 'editorial_newsletter_source': {
      result = {source:localNewsletterSource(state, body.sourceIssueId, body.sourceVersion, body.full === true)};
      break;
    }
    case 'editorial_save_newsletter_selection': {
      const issue = state.issues.find(issue => issue.id === body.issueId);
      if (!issue || issue.kind !== 'newsletter' || issue.version !== body.version) throw new Error('Die Ausgabe wurde geändert. Bitte neu laden.');
      if (body.sourceIssueId !== null) {
        if (!Number.isInteger(body.sourceVersion) || body.sourceVersion < 1) throw new Error('Bitte die Heftfassung neu auswählen.');
        issue.newsletter_selection = newsletterSelection(localNewsletterSource(state,body.sourceIssueId,body.sourceVersion),body.articleIds,body.subtitles);
      } else {
        if (!Array.isArray(body.articleIds) || body.articleIds.length) throw new Error('Bitte ein Stadionheft auswählen.');
        issue.newsletter_selection = null;
      }
      touch(state,issue.id);
      result = {issue};
      break;
    }
    case 'editorial_save_stadium_layout': {
      const issue = state.issues.find(item => item.id === body.issueId && item.kind === 'stadium');
      if (!issue || !Number.isInteger(body.version) || issue.version !== body.version) throw new Error('Die Ausgabe wurde geändert. Bitte neu laden.');
      const settings = saveStadiumLayoutSettings(issue,body.settings,state.articles.filter(article => article.issue_id === issue.id));
      if (JSON.stringify(issue.stadium_layout) !== JSON.stringify(settings)) {
        issue.stadium_layout = settings;
        touch(state,issue.id);
      }
      result = {issue};
      break;
    }
    case 'editorial_save_newsletter_banners': {
      const issue=state.issues.find(issue=>issue.id===body.issueId);
      if (!issue || issue.kind!=='newsletter' || issue.version!==body.version) throw new Error('Die Ausgabe wurde geändert. Bitte neu laden.');
      const settings=newsletterBannerSettings(issue,body.banners);
      for (const block of settings.banners) for(const item of block.items) {
        if(!item.dataUrl) continue;
        decodeEditorialCover(item.dataUrl);
        item.photo_path=crypto.randomUUID();
        await localImageStore('readwrite',store=>store.put(item.dataUrl,item.photo_path));
        delete item.dataUrl;
      }
      issue.newsletter_settings=settings;
      touch(state,issue.id);
      result={issue};
      break;
    }
    case 'editorial_save_newsletter_layout': {
      const blocks=body.layoutOrder!==undefined;
      const issue = state.issues.find(issue => issue.id === body.issueId);
      if (!issue || issue.kind !== 'newsletter' || issue.version !== body.version) throw new Error('Die Ausgabe wurde geändert. Bitte neu laden.');
      const articles = state.articles.filter(article=>article.issue_id===issue.id).map(article=>({...article,
        department_group:departments.find(department=>department.id===article.department_id)?.audience_group,
        team_slug:teams.find(team=>team.id===article.team_id)?.slug,
      }));
      const snapshot={...issue,articles};
      const settings = {...issue.newsletter_settings};
      if (body.visibility !== undefined) {
        settings.layoutHidden = newsletterLayoutVisibility(snapshot,body.visibility);
      } else {
        const order=blocks?normalizeNewsletterLayoutOrder(body.layoutOrder):normalizeNewsletterArticleOrder(body.articleOrder);
        const available = new Set((blocks?newsletterLayout(snapshot,{includeHidden:true,includeStadium:true}):newsletterArticles(snapshot)).map(article=>article.layoutKey));
        if(order.some(key=>!available.has(key)))throw new Error('Die Reihenfolge enthält nicht mehr verfügbare Elemente. Bitte neu laden.');
        Object.assign(settings,blocks?{layoutOrder:order,...(!order.length?{articleOrder:[]}:{} )}:{articleOrder:order,layoutOrder:[]});
      }
      issue.newsletter_settings = settings;
      touch(state,issue.id);
      result = {issue};
      break;
    }
    case 'editorial_save_newsletter_settings': {
      const issue = state.issues.find(issue => issue.id === body.issueId);
      if (!issue || issue.kind !== 'newsletter' || issue.version !== body.version) throw new Error('Die Ausgabe wurde geändert. Bitte neu laden.');
      const settings=normalizeNewsletterSettings(body.settings);
      newsletterCalendarSnapshot({...issue,newsletter_settings:settings},previewClubCalendar());
      settings.articleOrder=normalizeNewsletterArticleOrder(issue.newsletter_settings?.articleOrder ?? []);
      settings.layoutOrder=normalizeNewsletterLayoutOrder(issue.newsletter_settings?.layoutOrder ?? []);
      settings.layoutHidden=normalizeNewsletterLayoutOrder(issue.newsletter_settings?.layoutHidden ?? []);
      if (issue.newsletter_settings?.banners) settings.banners=issue.newsletter_settings.banners;
      if (settings.stadiumIssue && settings.stadiumIssue !== issue.newsletter_settings?.stadiumIssue) localStadiumCover(state,settings.stadiumIssue);
      issue.newsletter_settings = settings;
      touch(state, issue.id);
      result = {issue};
      break;
    }
    case 'editorial_save_cover_settings':
    case 'editorial_save_cover_defaults': {
      const issue = state.issues.find(issue => issue.id === body.issueId);
      if (!issue || issue.kind !== 'stadium' || issue.version !== body.version) throw new Error('Die Ausgabe wurde geändert. Bitte neu laden.');
      const settings = normalizeEditorialCoverSettings(body.settings);
      if (settings.articles.some(item => !state.articles.some(article => article.id === item.id && article.issue_id === issue.id && article.kind !== 'sports')) || settings.teamSlugs.some(slug => !teams.some(team => team.slug === slug && team.active !== false))) throw new Error('Die Auswahl enthält nicht verfügbare Beiträge oder Mannschaften.');
      issue.cover_settings = settings;
      if (body.action === 'editorial_save_cover_defaults') state.coverDefaults = editorialCoverTemplate(settings, state.articles.filter(a => a.issue_id === issue.id));
      touch(state, issue.id);
      result = {issue};
      break;
    }
    case "editorial_save_article": {
      if (!state.issues.some((i) => i.id === body.issueId))
        throw new Error("Ausgabe nicht gefunden.");
      if(body.id){const existing=findArticle(state,body.id,body.version);if(existing.kind==='event'&&currentPreviewEvent(existing.event_snapshot)){const issue=state.issues.find(issue=>issue.id===body.issueId);refreshPreviewEventArticles(state,issue,{strict:true});result={article:existing,warning:'',rewritten:false};break;}}
      const title = String(body.title ?? "").trim(),
        text = String(body.body ?? ""),
        author = String(body.author ?? "").trim();
      if (
        !title ||
        title.length > 180 ||
        text.length > 30000 ||
        author.length > 180
      )
        throw new Error("Bitte Titel und Textlänge prüfen.");
      if (!ARTICLE_STATUSES.includes(body.status))
        throw new Error("Ungültiger Status.");
      if (body.status === "ready" && !text.trim())
        throw new Error("Ein leerer Beitrag kann nicht fertig sein.");
      const existing = body.id
        ? findArticle(state, body.id, body.version)
        : null;
      if (existing?.status === 'waived') throw new Error('Bitte zuerst den Verzicht aufheben, um den Beitrag zu bearbeiten.');
      if (body.status === 'waived') throw new Error('Bitte den Verzicht-Button verwenden.');
      if (existing?.automatic_sports) throw new Error('Sportdaten werden automatisch erzeugt. Bitte den Sportdatenabruf verwenden.');
      if (existing && existing.issue_id !== body.issueId)
        throw new Error("Ungültige Ausgabe.");
      const saved =
        existing ||
        article({ title, kind: "free", position: 1000 }, body.issueId);
      const bodyFormat = editorialFormat(text,body.body_format === undefined && saved.body === text ? saved.body_format : body.body_format);
      const subtitle = editorialSubtitle(body.subtitle === undefined ? saved.subtitle : body.subtitle);
      const galleryGroups = body.gallery_groups === undefined ? saved.gallery_groups || [] : await prepareLocalGalleries(saved, body.gallery_groups);
      if (body.person_ids !== undefined) people = await localEditorialPeople();
      const peopleSnapshot = body.person_ids === undefined ? saved.people_snapshot || [] : localSelectedPeople(saved,body.person_ids);
      const selectedAuthor = saved.kind !== 'free' && peopleSnapshot.length ? peopleSnapshot.map(person => person.name).join(' & ') : author;
      const changed =
        JSON.stringify(galleryGroups) !== JSON.stringify(saved.gallery_groups || []) ||
        JSON.stringify(peopleSnapshot) !== JSON.stringify(saved.people_snapshot || []) ||
        saved.body !== text ||
        JSON.stringify(saved.body_format || []) !== JSON.stringify(bodyFormat) ||
        saved.title !== title ||
        (saved.subtitle || '') !== subtitle ||
        saved.author !== selectedAuthor ||
        (saved.department_id || null) !== (body.department_id || null);
      if (body.status === "ready" && (saved.status !== "ready" || changed))
        throw new Error(
          "Bitte speichern und dann den Freigabe-Button verwenden.",
        );
      const needsRewrite =
        saved.kind !== "sports" &&
        Boolean(text.trim()) &&
        (saved.body !== text || body.rewrite);
      if (saved.body !== text) saved.original_body = text;
      Object.assign(saved, {
        title,
        subtitle,
        body: text,
        body_format: bodyFormat,
        author: selectedAuthor,
        people_snapshot: peopleSnapshot,
        gallery_groups: galleryGroups,
        department_id: body.department_id || null,
        status: needsRewrite || changed ? "review" : body.status,
        version: existing ? saved.version + 1 : 1,
      });
      if (!existing) state.articles.push(saved);
      revision(state, saved);
      result = {
        article: saved,
        rewritten: false,
        warning: needsRewrite
          ? "Lokal gespeichert. In dieser Vorschau ist die KI-Überarbeitung deaktiviert."
          : "",
      };
      break;
    }
    case 'editorial_waive_article': {
      const saved = findArticle(state, body.id, body.version);
      if (saved.kind !== 'coach' || saved.automatic_sports) throw new Error('Verzicht ist nur für Trainergrußworte möglich.');
      if (typeof body.waived !== 'boolean') throw new Error('Bitte Verzicht auswählen oder aufheben.');
      if ((saved.status === 'waived') !== body.waived) {
        saved.status = body.waived ? 'waived' : saved.body.trim() ? 'review' : 'draft';
        saved.approved_at = null;
        saved.approved_by = null;
        saved.version++;
        revision(state, saved);
      }
      result = {article: saved};
      break;
    }
    case "editorial_approve_article": {
      const saved = findArticle(state, body.id, body.version);
      if (saved.automatic_sports) throw new Error('Sportdaten werden automatisch freigegeben.');
      if (saved.status === 'waived') throw new Error('Bitte zuerst den Verzicht aufheben und den Beitrag prüfen.');
      if (!saved.body.trim())
        throw new Error("Ein leerer Beitrag kann nicht freigegeben werden.");
      saved.status = "ready";
      saved.version++;
      saved.approved_at = new Date().toISOString();
      revision(state, saved);
      result = { article: saved };
      break;
    }
    case "editorial_cover": {
      const issue = state.issues.find((i) => i.id === body.issueId);
      if (!issue || issue.version !== body.version)
        throw new Error("Die Ausgabe wurde geändert. Bitte neu laden.");
      const alt = String(body.alt || issue.title).trim(), credit = String(body.credit || '').trim();
      if (alt.length > 300 || credit.length > 300) throw new Error('Bildbeschreibung und Bildnachweis dürfen höchstens 300 Zeichen enthalten.');
      if (body.dataUrl == null) {
        if (!issue.cover_path && !issue.cover_url) throw new Error('Bitte zuerst ein Titelbild auswählen.');
      } else {
        decodeEditorialCover(body.dataUrl);
        issue.cover_url = body.dataUrl;
        issue.cover_path = "local-demo";
      }
      issue.cover_alt = alt;
      issue.cover_credit = credit;
      issue.version++;
      result = { issue };
      break;
    }
    case "editorial_events":
      if (body.calendarOnly === true) { result = previewClubCalendar(); break; }
      result = {
        events: [...previewClubCalendar().events,
          {
            source_id: "demo-story",
            title: "Vereinsfest (Beispiel)",
            date: day(14),
            time: "14:00",
            location: "Vereinsgelände",
            description:
              "Ein gemeinsamer Nachmittag für Mitglieder, Familien und Freunde des Vereins. Beispieltermin der lokalen Vorschau.",
          },
          {
            source_id: "demo-story-2",
            title: "Jugendturnier (Beispiel)",
            date: day(20),
            time: "10:00",
            location: "Sportplatz",
            description:
              "Unser Nachwuchs lädt zu einem Turniertag ein. Dieser Termin ist ein Beispiel.",
          },
        ],
      };
      break;
    case "editorial_add_event": {
      if (!state.issues.some((i) => i.id === body.issueId))
        throw new Error("Ausgabe nicht gefunden.");
      const event = currentPreviewEvent(body.event) || normalizeEditorialEvent(body.event);
      if (
        event.source_id &&
        state.articles.some(
          (a) =>
            a.issue_id === body.issueId &&
            a.event_snapshot?.source_id === event.source_id &&
            a.event_snapshot?.date === event.date,
        )
      )
        throw new Error("Dieser Termin ist bereits ausgewählt.");
      const saved = article(
        { title: event.title, kind: "event", position: 2000 },
        body.issueId,
      );
      Object.assign(saved, {
        body: event.description||event.title,
        original_body: event.description||event.title,
        event_snapshot: event,
        status: "review",
      });
      state.articles.push(saved);
      revision(state, saved);
      result = { article: saved };
      break;
    }
    case "editorial_delete_article":
    case "editorial_remove_event": {
      const saved = findArticle(state, body.id, body.version);
      if (body.action === 'editorial_remove_event' ? saved.kind !== 'event' : !editorialCanDeleteArticle(saved, teams.find(team => team.id === saved.team_id)))
        throw new Error('Nur weitere Beiträge können gelöscht werden.');
      state.articles = state.articles.filter((a) => a.id !== saved.id);
      state.revisions = state.revisions.filter(revision => revision.article_id !== saved.id);
      touch(state, saved.issue_id);
      result = { removed: true };
      break;
    }
    case "editorial_preview_issue": {
      const issue = state.issues.find((i) => i.id === body.issueId);
      if (!issue || issue.version !== body.version)
        throw new Error("Die Ausgabe wurde geändert. Bitte neu laden.");
      if(!body.forExport)refreshPreviewEventArticles(state,issue,{strict:true});
      people = await localEditorialPeople();
      for (const article of state.articles.filter(article => article.issue_id === issue.id && article.status !== 'waived' && article.people_snapshot?.length)) {
        const portraits = localSelectedPeople(article,article.people_snapshot.map(person => person.person_id));
        if (JSON.stringify(portraits) !== JSON.stringify(article.people_snapshot)) {
          article.people_snapshot = portraits;article.status = article.body.trim() ? 'review' : 'draft';article.approved_at = null;article.approved_by = null;article.version++;
          touch(state,issue.id);
        }
      }
      if (issue.kind === 'stadium' && !stadiumBlockHidden(issue,'sponsors') && JSON.stringify(issue.advertising) !== JSON.stringify(previewAdvertising)) {
        issue.advertising = structuredClone(previewAdvertising);
        touch(state, issue.id);
      }
      if (issue.kind === 'stadium' && !stadiumBlockHidden(issue,'calendar')) {
        const calendar = prepareStadiumCalendar(issue,previewClubCalendar(),state.articles.filter(article => article.issue_id === issue.id && article.kind === 'event'));
        if (JSON.stringify(calendar) !== JSON.stringify(issue.stadium_calendar)) {
          issue.stadium_calendar = calendar;
          touch(state,issue.id);
        }
      }
      if (issue.kind === 'newsletter' && !issue.advertising?.newsletterSponsors) {
        issue.advertising = {issueDate:issue.publishes_on,ads:[],newsletterSponsors:previewNewsletterSponsors};
        touch(state,issue.id);
      }
      if (issue.kind === 'newsletter' && !newsletterLayoutHidden(issue,'block:announcements')) {
        if (body.forExport && !issue.newsletter_calendar) throw new Error('Bitte zuerst die aktuelle E-Mail-Vorschau mit den Vereinsterminen öffnen.');
        if (!body.forExport) {
          const calendar = newsletterCalendarSnapshot(issue,previewClubCalendar());
          if (JSON.stringify(calendar) !== JSON.stringify(issue.newsletter_calendar)) {
            issue.newsletter_calendar = calendar;
            touch(state,issue.id);
          }
        }
      }
      issue.brand_settings=previewSuiteBrand();
      issue.previewed_version = issue.version;
      result = {
        snapshot: withPreviewAdvertisements({
          ...editorialPublicSnapshot(
            issue,
            state.articles.filter((a) => a.issue_id === issue.id).map(article => ({...article,department_group:departments.find(audience => audience.id === article.department_id)?.audience_group})),
            teams,
          ),
          brand: issue.brand_settings,
          demo: true,
        }),
      };
      break;
    }
    case "editorial_publish_issue": {
      const issue = state.issues.find((i) => i.id === body.issueId);
      if (!issue || issue.version !== body.version)
        throw new Error("Die Ausgabe wurde geändert. Bitte neu laden.");
      const articles = state.articles.filter((a) => a.issue_id === issue.id);
      if (!editorialReleaseState(issue, articles).canPublish)
        throw new Error(
          "Bitte alle Beiträge freigeben, ein Titelbild hochladen und die aktuelle Vorschau prüfen.",
        );
      issue.published_version = issue.version;
      issue.published_at = new Date().toISOString();
      state.publications.push({
        ...editorialPublicSnapshot(issue, articles, teams),
        brand: issue.brand_settings,
        published_at: issue.published_at,
        demo: true,
      });
      result = { issue, url: "/stadionheft/" + issue.id, demo: true };
      break;
    }
    case "editorial_revisions":
      result = {
        revisions: state.revisions
          .filter((r) => r.article_id === body.id)
          .sort((a, b) => b.version - a.version)
          .slice(0, 30),
      };
      break;
    case 'editorial_prepare_sports': {
      const issue = state.issues.find(i => i.id === body.issueId);
      if (!issue || issue.kind !== 'stadium') throw new Error('Kein Stadionheft.');
      for (const seed of editorialSeeds('stadium', teams).filter(seed => seed.kind === 'sports')) {
        if (!state.articles.some(a => a.issue_id === issue.id && a.team_id === seed.team_id && a.kind === 'sports')) {
          const saved = article(seed, issue.id);
          state.articles.push(saved);
          revision(state, saved);
        }
      }
      result = { articles: state.articles.filter(a => a.issue_id === issue.id && a.kind === 'sports') };
      break;
    }
    case "editorial_sports": {
      const saved = findArticle(state, body.id, body.version);
      if (saved.kind !== "sports") throw new Error("Kein Sportbeitrag.");
      const team = teams.find(team => team.id === saved.team_id);
      const source = previewSports.find(item => item.team.id === saved.team_id);
      if (!source) throw new Error('Für diese Mannschaft fehlen lokale Sportdaten.');
      const issue = state.issues.find(i => i.id === saved.issue_id);
      const snapshot = structuredClone(source.snapshot);
      snapshot.teamPhoto = localTeamPhoto(team);
      snapshot.compact = editorialTeamProfile(team).compact;
      snapshot.upcoming = snapshot.upcoming.filter(match => match.date >= issue.publishes_on);
      snapshot.lastMatches = snapshot.lastMatches.filter(match => match.date <= issue.publishes_on);
      snapshot.referenceDate = issue.publishes_on;
      snapshot.cutoff = issue.publishes_on;
      snapshot.warning = 'Lokaler Quellenstand vom 20.09.2026; kein Live-Abruf. ' + (snapshot.warning || '');
      saved.body = editorialSportsBody(team, snapshot);
      snapshot.generatedBody = saved.body;
      snapshot.autoApprovalEligible = Boolean(snapshot.matchesUrl) && (Boolean(snapshot.table) || (snapshot.warning || '').includes('keine Verbandstabelle hinterlegt'));
      saved.original_body = saved.body;
      saved.automatic_sports = editorialTeamProfile(team).automaticSports;
      saved.status = saved.automatic_sports ? (snapshot.autoApprovalEligible ? 'ready' : 'draft') : 'review';
      saved.approved_by = null;
      saved.approved_at = saved.status === 'ready' ? new Date().toISOString() : null;
      saved.version++;
      saved.source_snapshot = snapshot;
      revision(state, saved);
      result = {
        article: saved,
        warning: saved.source_snapshot.warning,
      };
      break;
    }
    default:
      throw new Error(
        "Diese Funktion ist in der lokalen Vorschau nicht verfügbar.",
      );
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    throw new Error(
      "Der lokale Demo-Speicher ist voll. Bitte ein kleineres Titelbild verwenden.",
    );
  }
  const output=structuredClone(result);
  if(output.article) output.article=await localArticleGalleries(output.article);
  if(output.articles) output.articles=await Promise.all(output.articles.map(article=>localArticleGalleries(article)));
  if(output.snapshot) {
    resolveLocalNewsletterArticles(state, output.snapshot);
    output.snapshot=await localSnapshotGalleries(output.snapshot);
  }
  return output;
}
export function createClient() {
  return {
    auth: {
      getSession: async () => ({
        data: { session: previewPersona?{ access_token: "local-preview" }:null },
      }),
      signOut: async () => {previewPersona=null;sessionStorage.removeItem('bsv-suite-preview-user');history.replaceState(null,'','/?previewUser=login');return {error:null}},
      signInWithPassword:async({email,password})=>{try{await suitePreviewLogin(email,password);return {data:{session:{access_token:'local-preview'}},error:null}}catch(error){return {data:{},error}}},
      setSession:async()=>({data:{session:{access_token:'local-preview'}},error:null}),
      updateUser:async({password})=>{
        if(!previewPersona)return {error:new Error('Bitte zuerst anmelden.')};
        if(typeof password!=='string'||password.length<10)return {error:new Error('Bitte mindestens 10 Zeichen verwenden.')};
        sessionStorage.setItem(previewPasswordKey,JSON.stringify({...previewPasswords(),[previewPersona]:password}));
        return {error:null};
      },
    },
  };
}

function localStadiumPublications(state) {
  return state.publications.map(snapshot=>({issue_id:snapshot.id,issue_version:snapshot.version,published_at:snapshot.published_at,snapshot}));
}
function localStadiumArchive(state) {
  return newsletterStadiumArchive(localStadiumPublications(state),location.origin);
}
function localStadiumCover(state,issueId='') {
  const selected=selectNewsletterStadiumCover(localStadiumArchive(state),issueId);
  if (!selected) return null;
  const snapshot=state.publications.find(snapshot=>snapshot.id===selected.id && snapshot.version===selected.version);
  return {...selected,photo_url:snapshot.cover_url || null,alt:snapshot.cover_alt || `Cover · ${selected.title}`};
}

function localNewsletterSource(state, id, version, full = false) {
  if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw new Error('Ungültige Heftfassung.');
  const snapshot = state.publications.filter(p => p.id === id && (version === undefined || p.version === version)).at(-1);
  return newsletterSource(snapshot && {issue_id:snapshot.id,issue_version:snapshot.version,published_at:snapshot.published_at,snapshot},{full});
}
function resolveLocalNewsletterArticles(state, snapshot) {
  const selection = snapshot.newsletter_selection;
  if (!selection?.articles?.length) return;
  const source = state.publications.find(item => item.id === selection.issue_id && item.version === selection.issue_version);
  for (const article of selection.articles) {
    const original = source?.articles.find(item => item.id === article.id);
    if (original) Object.assign(article,{body:original.body,body_format:original.body_format || [],galleries:original.galleries || []});
  }
}
export async function editorialPreviewPublication(id, version = null) {
  if (version !== null && (!/^[1-9][0-9]{0,9}$/.test(version) || Number(version)>2147483647)) throw new Error('Diese Heftfassung ist nicht verfügbar.');
  const snapshot = load()
    .publications.filter((p) => p.id === id && (version === null || p.version === Number(version)))
    .at(-1);
  if (!snapshot)
    throw new Error("Diese Ausgabe ist noch nicht veröffentlicht.");
  if (snapshot.kind === 'newsletter') {
    const visible = newsletterVisibleSnapshot(structuredClone(snapshot));
    return localSnapshotGalleries(withPreviewAdvertisements({...visible,newsletter_stadium_cover:newsletterLayoutHidden(visible,'block:stadium') ? null : localStadiumCover(load(),visible.newsletter_settings?.stadiumIssue || '')}));
  }
  return localSnapshotGalleries(withPreviewAdvertisements(structuredClone(snapshot)));
}

// Large photo data live outside localStorage; article revisions keep immutable IDs only.
async function localImageStore(mode, callback) {
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('bsv-editorial-images',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('images');
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  try {return await new Promise((resolve,reject)=>{
    const tx=db.transaction('images',mode),request=callback(tx.objectStore('images'));
    tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });} finally{db.close();}
}
async function prepareLocalGalleries(article,input){
  const groups=normalizeEditorialGalleries(input);
  if(article.kind!=='free' && groups.length)throw new Error('Bildgruppen sind für freie Beiträge vorgesehen.');
  const existing=new Map((article.gallery_groups || []).flatMap(group=>group.images).map(image=>[image.id,image]));
  let total=0;
  for(const group of groups) for(const image of group.images){
    if(image.team_id){
      const photo = localTeamPhotoLibrary().find(photo => photo.team_id === image.team_id);
      if (!photo) throw new Error('Für diese Mannschaft ist kein Bild mehr hinterlegt.');
      image.photo_url = photo.photo_url;
      image.team_photo = true;
      delete image.team_id;
    }else if(image.dataUrl){
      total+=decodeEditorialCover(image.dataUrl).bytes.length;
      if(total>30*1024*1024)throw new Error('Bitte höchstens 30 MB Bilder auf einmal speichern.');
      image.photo_path=crypto.randomUUID();
      await localImageStore('readwrite',store=>store.put(image.dataUrl,image.photo_path));
      delete image.dataUrl;
    }else{
      const saved = existing.get(image.id);
      if (saved?.team_photo) { image.photo_url=saved.photo_url;image.team_photo=true;continue; }
      if(!saved?.photo_path)throw new Error('Bild gehört nicht zu diesem Beitrag.');
      image.photo_path=existing.get(image.id).photo_path;
    }
  }
  return groups;
}
async function localArticleGalleries(article,field='gallery_groups'){
  return {...article,[field]:await Promise.all((article[field] || []).map(async group=>({...group,images:await Promise.all(group.images.map(async image=>({...image,photo_url:image.photo_path ? await localImageStore('readonly',store=>store.get(image.photo_path)) : image.photo_url})))})))};
}
async function localBannerImages(issue){
  if (!issue.newsletter_settings?.banners?.length) return issue;
  const copy=structuredClone(issue);
  for (const block of copy.newsletter_settings.banners) for (const item of block.items) {
    if (item.photo_path) item.photo_url=await localImageStore('readonly',store=>store.get(item.photo_path));
  }
  return copy;
}
async function localSnapshotGalleries(snapshot){
  snapshot=await localBannerImages(snapshot);
  const resolve = articles => Promise.all(articles.map(article=>localArticleGalleries(article,'galleries')));
  const selection = snapshot.newsletter_selection;
  return {...snapshot,...(snapshot.kind === 'stadium' ? {contacts:await localEditorialContacts()} : {}),
    ...(selection ? {newsletter_selection:{...selection,articles:await resolve(selection.articles)}} : {}),
    articles:await resolve(snapshot.articles)};
}
