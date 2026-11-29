export const SUITE_AREAS=['social_media','social_media_admin','sponsoring','stadium','newsletter','events','referees','corporate_identity','club_crests','trainer_management','trainer_compensation','trainer_contracts','hall_training','resources','cashbook','user_management'];
export const SUITE_AREA_LABELS={football_management:'Mannschaften',football_trainers:'Trainer',trainer_assignments:'Trainerverträge',trainer_finances:'Auswertung Trainerfinanzen',my_contract:'Mein Vertrag',social_media:'Social Media',social_media_admin:'Social Media · Administration',sponsoring:'Sponsoring',editorial:'Stadionheft & Newsletter',stadium:'Stadionheft',newsletter:'Newsletter',referees:'Schiedsrichter',corporate_identity:'Corporate Identity',club_crests:'Vereinswappen',trainer_management:'Ehrenamtliche',trainer_compensation:'Gehaltskonzept',trainer_contracts:'Trainerverträge',events:'Termine',resources:'Ressourcenverwaltung',hall_training:'Hallentraining',cashbook:'Kassenbuch',user_management:'Benutzerverwaltung'};
export function suitePermissionArea(area){return area==='editorial'?'stadium':['football_management','football_trainers'].includes(area)?'trainer_management':area;}
export function suiteNormalizeAreas(areas=[]){return [...new Set(areas.flatMap(area=>area==='editorial'?['stadium','newsletter','events']:[area]))].filter(area=>SUITE_AREAS.includes(area));}
export const SUITE_PERMISSION_GROUPS=[
 {key:'club',label:'Vereinsverwaltung',areas:['events','trainer_management']},
 {key:'sponsoring',label:'Sponsoring',areas:['sponsoring']},
 {key:'finances',label:'Finanzen',areas:['trainer_compensation','trainer_contracts','cashbook']},
 {key:'media',label:'Medien',areas:['corporate_identity','social_media','social_media_admin','stadium','newsletter']},
 {key:'sport',label:'Sport & Fußball',areas:['club_crests','referees']},
 {key:'organization',label:'Organisatorisch',areas:['hall_training','resources']},
 {key:'administration',label:'Administration',areas:['user_management']}
];
export const SUITE_PERMISSION_DETAILS={trainer_management:'Ehrenamtliche, Mannschaften und Trainerverwaltung',trainer_contracts:'Trainerverträge und Vertragszuordnung',trainer_compensation:'Gehaltskonzept und Finanzübersicht',cashbook:'Zugriff gemäß zusätzlicher Kassenbuchzuordnung'};
export function suiteMemberRoleKeys(member){return [...new Set(Array.isArray(member.suite_role_keys)&&member.suite_role_keys.length?member.suite_role_keys:[member.suite_role_key||'user'])];}
// Count sidebar functions, with Social Media administration inside its parent.
export function suiteHasArea(areas=[],area){if(area==='my_contract')return areas.includes(area);if(['trainer_assignments','trainer_finances'].includes(area))return areas.includes('trainer_compensation')||areas.includes('trainer_contracts');return suiteNormalizeAreas(areas).includes(suitePermissionArea(area));}
export function suiteNavigationAreas(areas=[]){
 const result=['my_contract','corporate_identity','sponsoring','social_media','stadium','newsletter','events','club_crests','trainer_management','football_management','football_trainers','trainer_compensation','trainer_assignments','trainer_finances','hall_training','resources','referees','cashbook','user_management'].map(a=>a==='social_media'&&!areas.includes(a)&&areas.includes('social_media_admin')?'social_media_admin':a).filter(a=>suiteHasArea(areas,a));return result;
}
export function suiteStartArea(areas=[],requested=''){
 const navigation=suiteNavigationAreas(areas);if(!navigation.length)return '';if(requested==='editorial')requested='stadium';if(suiteHasArea(areas,requested))return requested;if(requested==='social_media'&&areas.includes('social_media_admin'))return 'social_media_admin';return navigation.length===1?navigation[0]:'welcome';
}
export const SUITE_ROLE_SEEDS=[
 {key:'admin',label:'Super-Admin',access_areas:[...SUITE_AREAS],protected:true},
 {key:'user',label:'Benutzer',access_areas:['social_media']},
 {key:'trainer',label:'Trainer / Betreuer',access_areas:['hall_training','resources']},
 {key:'cashier',label:'Kasse',access_areas:['cashbook']},
 {key:'youth-leadership',label:'Jugendleitung',access_areas:['cashbook','trainer_management','hall_training','resources']},
 {key:'referee-admin',label:'Schiedsrichteradmin',access_areas:['referees']},
 {key:'sponsoring',label:'Sponsorenverwaltung',access_areas:['sponsoring']},
 {key:'club-office',label:'Vereinsverwaltung',access_areas:['events','trainer_management']},
 {key:'board',label:'Vorstand',access_areas:['events','trainer_management','hall_training','resources']},
 {key:'editorial',label:'Redaktion',access_areas:['stadium','newsletter']},
 {key:'events',label:'Veranstaltungen',access_areas:['events','resources']},
 {key:'supporters',label:'Förderverein',access_areas:['events','resources']},
];
export function suiteMemberRights(member,roles){
 const keys=suiteMemberRoleKeys(member);
 const inherited=keys.includes('admin')?[...SUITE_AREAS]:suiteNormalizeAreas(roles.filter(role=>keys.includes(role.key)).flatMap(role=>role.access_areas||[]));
 const extra=suiteNormalizeAreas(member.extra_access_areas||[]).filter(area=>area!=='user_management'&&!inherited.includes(area));
 return {inherited,extra,effective:[...new Set([...inherited,...extra])]};
}

export function validateSuitePerson(body,{allowShared=false}={}){
 const firstName=String(body.firstName||'').trim(),lastName=String(body.lastName||'').trim(),username=String(body.username||'').trim().toLowerCase();
 if(((!firstName||!lastName)&&!(allowShared&&!firstName&&!lastName))||firstName.length>80||lastName.length>100||!/^[a-z]{2,30}$/.test(username))throw new Error('Bitte Vorname, Nachname und ein Login aus 2 bis 30 Buchstaben eingeben.');
 return {...body,firstName,lastName,username};
}
