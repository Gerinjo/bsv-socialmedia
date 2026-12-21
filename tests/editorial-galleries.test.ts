import assert from 'node:assert/strict';
import {saveBannerUploads} from '../supabase/functions/_shared/editorial-galleries.ts';
import { prepareEditorialGalleries,withEditorialGalleries,withNewsletterGalleryImages,publishedNewsletterImage } from '../supabase/functions/_shared/editorial-galleries.ts';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aG1kAAAAASUVORK5CYII=';
Deno.test('galleries freeze private images, reuse only own references, strip paths from public response and clean partial uploads',async()=>{
 const uploaded:string[]=[],removed:string[]=[];
 const db={storage:{from(bucket:string){assert.equal(bucket,'editorial-galleries');return {
  upload:async(path:string)=>{uploaded.push(path);return {error:null};},
  remove:async(paths:string[])=>{removed.push(...paths);return {error:null};},
  createSignedUrl:async(path:string)=>({data:{signedUrl:'https://example.org/'+path},error:null}),
 };}}};
 const input=[{id:'group',title:'Fest',cover_id:'image',images:[{id:'image',alt:'Bild',dataUrl:png}]}];
 const prepared=await prepareEditorialGalleries(db,'issue',{kind:'free'},input);
 assert.equal(uploaded.length,1);assert.ok(!JSON.stringify(prepared.galleries).includes('dataUrl'));
 const reused=await prepareEditorialGalleries(db,'issue',{kind:'free',gallery_groups:prepared.galleries},prepared.galleries);
 assert.equal(uploaded.length,1);assert.deepEqual(reused.galleries,prepared.galleries);
 const signed=await withEditorialGalleries(db,{articles:[{galleries:prepared.galleries}]});
 assert.ok(signed.articles[0].galleries[0].images[0].photo_url);assert.equal(signed.articles[0].galleries[0].images[0].photo_path,undefined);
 await assert.rejects(prepareEditorialGalleries(db,'other',{kind:'free'},prepared.galleries),/gehört nicht/);
 await assert.rejects(prepareEditorialGalleries(db,'issue',{kind:'board'},input),/freie Beiträge/);
 await assert.rejects(prepareEditorialGalleries(db,'issue',{kind:'free'},[{...input[0],images:[input[0].images[0],{id:'bad',alt:'',dataUrl:'data:image/png;base64,aGVsbG8='}]}]),/gültiges Format/);
 assert.equal(uploaded.length,2);assert.deepEqual(removed,[uploaded[1]]);
});

Deno.test('banner uploads remain private until publication, preserve pinned links and roll back on stale writes',async()=>{
  const uploaded:string[]=[],removed:string[]=[];
  const db={storage:{from(bucket:string){assert.equal(bucket,'editorial-galleries');return {
    upload:async(path:string)=>{uploaded.push(path);return {error:null};},
    remove:async(paths:string[])=>{removed.push(...paths);return {error:null};},
    createSignedUrl:async()=>({data:{signedUrl:'https://example.org/preview'},error:null}),
  };}}};
  const settings={banners:[{id:'block',items:[{id:'item',mode:'upload',dataUrl:png}]}]};
  await assert.rejects(saveBannerUploads(db,'issue',structuredClone(settings),async()=>{throw new Error('conflict');}),/conflict/);
  assert.deepEqual(removed,uploaded);
  await saveBannerUploads(db,'issue',settings,async()=>true);
  assert.equal(uploaded.length,2);
  assert.doesNotMatch(JSON.stringify(settings),/dataUrl/);
  const snapshot={id:'issue',version:9,kind:'newsletter',articles:[],newsletter_settings:settings};
  const preview=await withEditorialGalleries(db,snapshot);
  const exported=withNewsletterGalleryImages(db,snapshot);
  assert.equal(preview.newsletter_settings.banners[0].items[0].photo_url,'https://example.org/preview');
  assert.equal(exported.newsletter_settings.banners[0].items[0].photo_url,'https://suite.bsvnordstern.de/newsletter/issue/bild/block/banner-item?version=9');
  assert.doesNotMatch(JSON.stringify([preview,exported]),/photo_path/);
  assert.equal(await publishedNewsletterImage(db,snapshot,'block','banner-item'),'https://example.org/preview');
  assert.equal(await publishedNewsletterImage(db,snapshot,'other','banner-item'),null);
});

Deno.test('central team images keep immutable public links in both magazine and newsletter galleries',async()=>{
 const teamId='00000000-0000-4000-8000-000000000001';
 const oldPath=teamId+'/'+'a'.repeat(64)+'.jpg',newPath=teamId+'/'+'b'.repeat(64)+'.jpg';
 let current:string|null=oldPath;
 const db={rpc:async(name:string,args:any)=>{assert.equal(name,'team_photo_source');assert.equal(args.team,teamId);return {data:{photoPath:current},error:null};},storage:{from(bucket:string){assert.equal(bucket,'team-photos');return {getPublicUrl:(path:string)=>({data:{publicUrl:'https://example.org/storage/v1/object/public/team-photos/'+path}})};}}};
 const input=[{id:'group',title:'Erste',cover_id:'image',images:[{id:'image',alt:'Mannschaftsbild',team_id:teamId,photo_url:'https://evil.example/ignored.jpg',team_photo_path:'forged'}]}];
 const prepared=await prepareEditorialGalleries(db,'issue',{kind:'free'},input);
 assert.equal(prepared.galleries[0].images[0].team_photo_path,oldPath);
 const article={kind:'free',gallery_groups:prepared.galleries};
 const snapshot=await withEditorialGalleries(db,{articles:[{galleries:prepared.galleries}]});
 const image=snapshot.articles[0].galleries[0].images[0];
 assert.equal(image.team_photo_path,undefined);assert.equal(image.photo_path,undefined);
 assert.ok(image.photo_url.endsWith(oldPath));assert.ok(!image.photo_url.includes('token='));
 const newsletter=withNewsletterGalleryImages(db,{articles:[{galleries:[{images:[{team_photo_path:oldPath,alt:'Erste'},{photo_path:'private/unavailable.jpg'}]}]}]});
 assert.deepEqual(newsletter.articles[0].galleries[0].images,[{alt:'Erste',photo_url:image.photo_url}]);
 current=newPath;
 const reused=await prepareEditorialGalleries(db,'issue',article,[{...input[0],images:[{id:'image',alt:'Geändert'}]}]);
 assert.equal(reused.galleries[0].images[0].team_photo_path,oldPath);
 const fresh=await prepareEditorialGalleries(db,'issue',{kind:'free'},input);
 assert.equal(fresh.galleries[0].images[0].team_photo_path,newPath);
 current=null;
 await assert.rejects(()=>prepareEditorialGalleries(db,'issue',{kind:'free'},input),/kein Bild mehr/);
 await assert.rejects(()=>prepareEditorialGalleries(db,'issue',{kind:'free'},[{...input[0],images:[{id:'image',alt:'',team_photo_path:oldPath}]}]),/gehört nicht/);
});

Deno.test('newsletter uploads retain their group and cover in delivery without disclosing expiring links or storage paths',async()=>{
 const paths:string[]=[];
 const db={storage:{from(bucket:string){assert.equal(bucket,'editorial-galleries');return {
  createSignedUrl:async(path:string)=>{paths.push(path);return {data:{signedUrl:'https://example.org/sign/'+path+'?token=private'}};},
 };}}};
 const galleries=[{id:'group',title:'Vereinsleben',cover_id:'second',images:[
  {id:'first',alt:'Eins',photo_path:'private/first.jpg'},
  {id:'second',alt:'Zwei',photo_path:'private/second.jpg'},
 ]}];
 const snapshot={kind:'newsletter',id:'issue',version:7,articles:[{id:'a',galleries}],newsletter_selection:{articles:[{id:'b',galleries}]}};
 const mail=withNewsletterGalleryImages(db,snapshot);
 assert.equal(mail.articles[0].galleries[0].cover_id,'second');
 assert.equal(mail.articles[0].galleries[0].images[1].photo_url,'https://suite.bsvnordstern.de/newsletter/issue/bild/a/second?version=7');
 assert.equal(mail.newsletter_selection.articles[0].galleries[0].images[1].photo_url,'https://suite.bsvnordstern.de/newsletter/issue/bild/b/second?version=7');
 assert.doesNotMatch(JSON.stringify(mail),/photo_path|private|token=/);
 assert.equal(await publishedNewsletterImage(db,snapshot,'other','second'),null);
 assert.equal(await publishedNewsletterImage(db,snapshot,'a','private/second.jpg'),null);
 assert.deepEqual(paths,[]);
 assert.equal(await publishedNewsletterImage(db,snapshot,'b','second'),'https://example.org/sign/private/second.jpg?token=private');
 assert.deepEqual(paths,['private/second.jpg']);
 const reader=await withEditorialGalleries(db,snapshot);
 assert.equal(reader.newsletter_selection.articles[0].galleries[0].images[1].id,'second');
 assert.doesNotMatch(JSON.stringify(reader),/photo_path/);
});
