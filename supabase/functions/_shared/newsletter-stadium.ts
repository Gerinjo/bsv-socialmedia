import {newsletterStadiumArchive,selectNewsletterStadiumCover} from '../../../src/newsletter-stadium-cover.mjs';

async function publications(db:any) {
  const {data,error}=await db.from('editorial_publications').select('issue_id,issue_version,published_at,snapshot')
    .eq('snapshot->>kind','stadium').order('published_at',{ascending:false}).order('issue_version',{ascending:false});
  if (error) throw new Error('Die veröffentlichten Stadionhefte konnten nicht aus der Club Suite geladen werden.');
  return data || [];
}

export async function loadNewsletterStadiumArchive(db:any) {
  return newsletterStadiumArchive(await publications(db));
}

export async function loadNewsletterStadiumCover(db:any,stadiumIssue='') {
  const source=await publications(db);
  const selected=selectNewsletterStadiumCover(newsletterStadiumArchive(source),stadiumIssue);
  if (!selected) return null;
  const snapshot=source.find((row:any)=>row.issue_id===selected.id && row.issue_version===selected.version)?.snapshot;
  const path=snapshot?.cover_path;
  if (!path) throw new Error('In dieser veröffentlichten Heftfassung fehlt das Cover. Bitte das Stadionheft prüfen.');
  if (typeof path !== 'string' || !path.startsWith(`${selected.id}/`) || path.includes('..')) throw new Error('Das veröffentlichte Stadionheft enthält ein ungültiges Coverbild.');
  const extension=String(path).match(/\.(jpg|jpeg|png|webp)$/i)?.[1]?.toLowerCase();
  if (!extension) throw new Error('Das veröffentlichte Stadionheft enthält ein ungültiges Coverbild.');
  const publicPath=`stadium-covers/${selected.id}/v${selected.version}.${extension}`;
  const {error}=await db.storage.from('editorial-covers').copy(path,publicPath,{destinationBucket:'editorial-public-images'});
  if (error && String(error.statusCode)!=='409' && !/already exists|duplicate/i.test(error.message || '')) throw new Error('Das veröffentlichte Stadionheft-Cover konnte nicht für den Newsletter bereitgestellt werden.');
  return {...selected,photo_url:db.storage.from('editorial-public-images').getPublicUrl(publicPath).data.publicUrl,alt:snapshot.cover_alt || `Cover · ${selected.title}`};
}
