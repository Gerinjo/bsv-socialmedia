import {readFile,writeFile} from 'node:fs/promises';
import {dirname,resolve,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const [name,output]=process.argv.slice(2);
if(!/^[a-z][a-z0-9-]+$/.test(name||'')||!output)throw new Error('Aufruf: node scripts/package-edge-function.mjs <function> <output.json>');
const files=new Map();
async function collect(file){
 if(files.has(file))return;
 const content=await readFile(resolve(root,file),'utf8');files.set(file,{name:file,content});
 for(const match of content.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g))if(match[1].startsWith('.'))await collect(posix.normalize(posix.join(posix.dirname(file),match[1])));
}
await collect(`supabase/functions/${name}/index.ts`);
for(const config of ['deno.json','deno.jsonc']){try{await collect(`supabase/functions/${name}/${config}`);}catch(error){if(error.code!=='ENOENT')throw error;}}
if(name==='social-media-admin-api'){
 // This API uses only the two contract fonts, not the much larger story artwork.
 // Fail closed if another consumer is added rather than silently omitting its assets.
 const path='supabase/functions/_shared/story-assets.generated.ts',generated=files.get(path);
 const consumers=[...files.values()].filter(file=>file!==generated&&file.content.includes('story-assets.generated'));
 if(consumers.length!==1||consumers[0].name!=='supabase/functions/_shared/trainer-contract-pdf.mjs'||/\bSTORY_ASSETS\s*\[|\bSTORY_TEMPLATES\b/.test(consumers[0].content))throw new Error('Asset-Abhängigkeiten der Admin-API haben sich geändert. Paketierung prüfen.');
 const assets=JSON.parse(generated.content.match(/export const STORY_ASSETS = (.*) as const;/)[1]);
 const keys=[...new Set([...consumers[0].content.matchAll(/STORY_ASSETS\.(\w+)/g)].map(match=>match[1]))];
 const subset=Object.fromEntries(keys.map(key=>[key,assets[key]]));
 if(!keys.length||Object.values(subset).some(asset=>!asset?.base64))throw new Error('Vertrags-Schrift fehlt.');
 generated.content='// Deployment subset: identical PDF fonts; unused story assets are omitted.\nexport const STORY_ASSETS = '+JSON.stringify(subset)+' as const;\n';
}
const json=JSON.stringify([...files.values()]);await writeFile(resolve(output),json);
console.log(JSON.stringify({function:name,files:files.size,bytes:Buffer.byteLength(json),output:resolve(output)}));
