import assert from 'node:assert/strict';
import {loadNewsletterStadiumArchive,loadNewsletterStadiumCover} from '../supabase/functions/_shared/newsletter-stadium.ts';

const id='10000000-0000-4000-8000-000000000001';
const newerId='20000000-0000-4000-8000-000000000002';
const publication=(issueId=id,version=2,published='2026-11-20T12:00:00Z')=>({
  issue_id:issueId,issue_version:version,published_at:published,
  snapshot:{id:issueId,kind:'stadium',title:`Heft ${version}`,cover_path:`${issueId}/saved-cover.png`,cover_alt:'Veröffentlichtes Titelbild',articles:[{body:'Nicht in die Auswahlliste übernehmen'}]},
});
function database(rows:any[],copyError:any=null,queryError:any=null) {
  const calls:any[]=[];
  const query:any={
    select(fields:string){calls.push(['select',fields]);return query;},
    eq(...args:any[]){calls.push(['eq',...args]);return query;},
    order(...args:any[]){calls.push(['order',...args]);return query;},
    then(resolve:any){return Promise.resolve({data:rows,error:queryError}).then(resolve);},
  };
  return {calls,db:{
    from(table:string){calls.push(['from',table]);assert.equal(table,'editorial_publications');return query;},
    storage:{from(bucket:string){return {
      async copy(...args:any[]){calls.push(['copy',bucket,...args]);return {error:copyError};},
      getPublicUrl(path:string){calls.push(['public',bucket,path]);return {data:{publicUrl:`https://storage.example.org/${bucket}/${path}`}};},
    };}},
  }};
}
Deno.test('newsletter stadium metadata comes only from publications and excludes private article/image data',async()=>{
  const {db,calls}=database([publication(),publication(id,1),publication(newerId,1,'2026-11-25T12:00:00Z')]);
  const archive=await loadNewsletterStadiumArchive(db);
  assert.deepEqual(archive.map((edition:any)=>[edition.id,edition.version]),[[newerId,1],[id,2]]);
  assert.match(archive[1].url,new RegExp(`/stadionheft/${id}\\?version=2$`));
  assert.ok(calls.some(call=>call[0]==='eq'&&call[1]==='snapshot->>kind'&&call[2]==='stadium'));
  assert.doesNotMatch(JSON.stringify(archive),/cover_path|saved-cover|articles|Nicht in/);
  assert.ok(!calls.some(call=>call[0]==='copy'));
});
Deno.test('selected Suite cover uses the frozen publication and a permanent version-specific public copy',async()=>{
  for(const error of [null,{statusCode:'409',message:'The resource already exists'}]){
    const {db,calls}=database([publication(newerId,1,'2026-11-25T12:00:00Z'),publication()],error);
    const cover=await loadNewsletterStadiumCover(db,id);
    assert.equal(cover?.title,'Heft 2');
    assert.equal(cover?.alt,'Veröffentlichtes Titelbild');
    assert.equal(cover?.photo_url,`https://storage.example.org/editorial-public-images/stadium-covers/${id}/v2.png`);
    assert.deepEqual(calls.find(call=>call[0]==='copy'),['copy','editorial-covers',`${id}/saved-cover.png`,`stadium-covers/${id}/v2.png`,{destinationBucket:'editorial-public-images'}]);
  }
});
Deno.test('empty publication archive needs no external lookup or cover; unavailable internal choices fail explicitly',async()=>{
  const empty=database([]);
  assert.deepEqual(await loadNewsletterStadiumArchive(empty.db),[]);
  assert.equal(await loadNewsletterStadiumCover(empty.db),null);
  assert.equal(await loadNewsletterStadiumCover(empty.db,'2026-27-ausgabe-5'),null);
  assert.ok(empty.calls.every(call=>call[0]!=='copy'&&call[0]!=='public'));
  await assert.rejects(()=>loadNewsletterStadiumCover(empty.db,id),/nicht als veröffentlichte Ausgabe/);
});
Deno.test('cover failures never fall back to a draft or external issue',async()=>{
  const failed=database([publication()],{statusCode:'403',message:'denied'});
  await assert.rejects(()=>loadNewsletterStadiumCover(failed.db,id),/konnte nicht/);
  assert.ok(!failed.calls.some(call=>call[0]==='public'));
  const wrong=publication();wrong.snapshot.cover_path=`${newerId}/other.png`;
  const invalid=database([wrong]);
  await assert.rejects(()=>loadNewsletterStadiumCover(invalid.db,id),/ungültiges Coverbild/);
  assert.ok(!invalid.calls.some(call=>call[0]==='copy'));
  const failedQuery=database([],null,{message:'database unavailable'});
  await assert.rejects(()=>loadNewsletterStadiumArchive(failedQuery.db),/konnten nicht aus der Club Suite geladen/);
});
