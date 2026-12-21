import assert from 'node:assert/strict';
import publications from '../supabase/functions/editorial-publications/index.ts';
import {setResourceApiContext} from './support/resource-api-auth.ts';

Deno.test('gallery image requests resolve visible published images of the requested version only',async()=>{
  const id='10000000-0000-4000-8000-000000000001';
  const base='https://local.invalid/?kind=newsletter&id='+id+'&image=cover';
  const article=(id:string)=>({id,galleries:[{images:[{id:'cover',photo_path:id+'/cover.jpg'}]}]});
  const snapshot={id,kind:'newsletter',version:7,articles:[article('own')],
    newsletter_settings:{layoutHidden:['own:own','stadium:hidden','banner:private'],banners:[
      {id:'private',items:[{id:'photo',photo_path:'private.jpg'}]},
      {id:'public',items:[{id:'photo',photo_path:'public.jpg'}]},
    ]},
    newsletter_selection:{articles:[article('hidden'),article('visible')]}};
  const paths:string[]=[];
  setResourceApiContext({supabaseAdmin:{
    from(name:string){
      assert.equal(name,'editorial_publications');
      const filters=new Map();
      return {
        select(){return this;},order(){return this;},limit(){return this;},
        eq(key:string,value:unknown){filters.set(key,value);return this;},
        maybeSingle(){
          assert.equal(filters.get('issue_id'),id);
          assert.equal(filters.get('snapshot->>kind'),'newsletter');
          return {data:filters.get('issue_version')===7?{snapshot}:null,error:null};
        },
      };
    },
    storage:{from(bucket:string){
      assert.equal(bucket,'editorial-galleries');
      return {createSignedUrl(path:string){paths.push(path);return {data:{signedUrl:'https://example.org/current'}};}};
    }},
  }});
  for(const query of ['&article=visible','&article=visible&version=8','&article=own&version=7','&article=hidden&version=7']){
    assert.equal((await publications.fetch(new Request(base+query))).status,404);
  }
  assert.deepEqual(paths,[]);
  const result=await publications.fetch(new Request(base+'&article=visible&version=7'));
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{url:'https://example.org/current'});
  assert.deepEqual(paths,['visible/cover.jpg']);
  const banner=base.replace('image=cover','image=banner-photo');
  for(const query of ['&article=private&version=7','&article=public&version=6','&article=public']) {
    assert.equal((await publications.fetch(new Request(banner+query))).status,404);
  }
  assert.equal((await publications.fetch(new Request(banner+'&article=public&version=7'))).status,200);
  assert.deepEqual(paths,['visible/cover.jpg','public.jpg']);
});
