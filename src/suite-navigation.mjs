export const SUITE_ROUTES = [
  {path:'/start',area:'welcome'},
  {path:'/mein-vertrag',area:'my_contract'},
  {path:'/corporate-identity',area:'corporate_identity',adminSection:'teams'},
  {path:'/sponsoring',area:'sponsoring',adminSection:'sponsors'},
  {path:'/sponsoring/zuweisungen',area:'sponsoring',adminSection:'assignments'},
  {path:'/social-media/spiele',area:'social_media',tab:'games'},
  {path:'/social-media/beitraege',area:'social_media',tab:'posts'},
  {path:'/social-media/stories',area:'social_media',tab:'stories'},
  {path:'/social-media/geburtstage',area:'social_media',tab:'birthdays'},
  {path:'/social-media/administration/instagram',area:'social_media_admin',adminSection:'instagram'},
  {path:'/social-media/administration/bereinigung',area:'social_media_admin',adminSection:'cleanup'},
  {path:'/redaktion/stadionheft',area:'stadium'},
  {path:'/redaktion/newsletter',area:'newsletter'},
  {path:'/vereinswappen',area:'club_crests',adminSection:'crests'},
  {path:'/ehrenamtliche/geschaeftsvorstand',area:'trainer_management',employeeGroup:'executive'},
  {path:'/ehrenamtliche/vorstand',area:'trainer_management',employeeGroup:'board'},
  {path:'/ehrenamtliche/jugendausschuss',area:'trainer_management',employeeGroup:'youth'},
  {path:'/ehrenamtliche/foerderverein',area:'trainer_management',employeeGroup:'supporters'},
  {path:'/mannschaften',area:'football_management',employeeGroup:'teams'},
  {path:'/trainer',area:'football_trainers',employeeGroup:'trainers'},
  {path:'/gehaltskonzept',area:'trainer_compensation'},
  {path:'/trainervertraege',area:'trainer_assignments',trainerTab:'contracts'},
  {path:'/trainervertraege/zuordnung',area:'trainer_assignments',trainerTab:'assignments'},
  {path:'/trainerfinanzen',area:'trainer_finances'},
  {path:'/hallentraining',area:'hall_training'},
  {path:'/ressourcen',area:'resources'},
  {path:'/termine',area:'events'},
  {path:'/schiedsrichterverwaltung',area:'referees'},
  {path:'/kassenbuch',area:'cashbook'},
  {path:'/kassenbuch/verwaltung',area:'cashbook',adminSection:'cashbook'},
  {path:'/benutzer',area:'user_management',adminSection:'members'},
  {path:'/benutzer/rollen',area:'user_management',adminSection:'roles'},
  {path:'/benutzer/aktivitaeten',area:'user_management',adminSection:'activity'},
];
const issueIdValid = value => /^[a-z0-9-]{1,80}$/i.test(value || '');

export function resolveSuiteRoute(area, options = {}) {
  if (area === 'editorial') area = 'stadium';
  if (area === 'trainer_contracts') area = 'trainer_assignments';
  if (area === 'trainer_management' && ['teams','trainers'].includes(options.employeeGroup)) area = options.employeeGroup === 'teams' ? 'football_management' : 'football_trainers';
  const candidates = SUITE_ROUTES.filter(route => route.area === area);
  const fields = ['adminSection','employeeGroup','tab','trainerTab'];
  const route = candidates.find(route => fields.every(key => !options[key] || !candidates.some(candidate => candidate[key]) || route[key] === options[key])) || candidates[0] || SUITE_ROUTES[0];
  return {...route,...(['stadium','newsletter'].includes(route.area) && issueIdValid(options.issueId) ? {issueId:options.issueId} : {})};
}

export function readSuiteRoute(input) {
  const url = new URL(input, 'https://suite.bsvnordstern.de');
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const route = SUITE_ROUTES.find(route => route.path === path);
  if (route) return {...route};
  for (const area of ['stadium','newsletter']) {
    const base = resolveSuiteRoute(area).path;
    if (path.startsWith(base + '/') && issueIdValid(path.slice(base.length + 1))) return resolveSuiteRoute(area,{issueId:path.slice(base.length + 1)});
  }
  if (path === '/') return resolveSuiteRoute(url.searchParams.get('area'), {
    adminSection:url.searchParams.get('section'), tab:url.searchParams.get('tab'),
    employeeGroup:url.searchParams.get('group'), issueId:url.searchParams.get('issue'),
  });
  return resolveSuiteRoute('welcome');
}

export function suiteRouteUrl(route, input) {
  const url = new URL(input, 'https://suite.bsvnordstern.de');
  const resolved = resolveSuiteRoute(route.area,route);
  url.pathname = resolved.path + (resolved.issueId ? '/' + resolved.issueId : '');
  for (const key of ['area','section','tab','group','issue']) url.searchParams.delete(key);
  return url;
}

export function isSuiteRoutePath(path) {
  return path === '/' || readSuiteRoute(path).path !== '/start' || /^\/start\/?$/.test(path);
}

// URL changes follow successful navigation. History traversal can be rejected by
// an existing unsaved-edit guard without losing the original history entry.
export function createSuiteNavigation({window:win, restore}) {
  const key = 'bsvSuiteNavigationIndex';
  let index = Number.isSafeInteger(win.history.state?.[key]) ? win.history.state[key] : 0;
  let current = new URL(win.location.href), restoring = false, reverting = false;
  win.history.replaceState({...win.history.state,[key]:index},'',current.href);
  function navigate(route,{replace=false}={}) {
    if (restoring) return;
    const next = suiteRouteUrl(route,win.location.href);
    if (next.href !== win.location.href) {
      if (!replace) index++;
      win.history[replace ? 'replaceState' : 'pushState']({...win.history.state,[key]:index},'',next.href);
    }
    current = next;
  }
  function onPop(event) {
    if (reverting) { reverting = false; return; }
    const target = event.state?.[key];
    let result;
    restoring = true;
    try { result = restore(readSuiteRoute(win.location.href)); }
    finally { restoring = false; }
    if (result === false) {
      if (Number.isSafeInteger(target) && target !== index) { reverting = true; win.history.go(index-target); }
      else win.history.replaceState({...win.history.state,[key]:index},'',current.href);
      return;
    }
    index = Number.isSafeInteger(target) ? target : index;
    current = new URL(win.location.href);
    if (result && typeof result === 'object') navigate(result,{replace:true});
  }
  win.addEventListener('popstate',onPop);
  return {navigate,destroy:()=>win.removeEventListener('popstate',onPop)};
}
