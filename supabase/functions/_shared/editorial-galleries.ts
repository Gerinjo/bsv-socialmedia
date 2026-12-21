import { normalizeEditorialGalleries, decodeEditorialCover } from '../../../src/editorial-publication.mjs';
import { editorialTeamPhotoUrl, resolveEditorialTeamPhoto } from './editorial-team-photo.ts';
const bucket = 'editorial-galleries';
export async function saveBannerUploads(db:any, issueId:string, settings:any, save:()=>Promise<any>) {
  const created:string[] = [];
  let total=0;
  try {
    for (const block of settings.banners) for (const item of block.items) {
      if (!item.dataUrl) continue;
      const decoded = decodeEditorialCover(item.dataUrl);
      total+=decoded.bytes.length;
      if (total>30*1024*1024) throw new Error('Bitte höchstens 30 MB Bilder auf einmal speichern.');
      const path=`${issueId}/${crypto.randomUUID()}.${decoded.extension}`;
      const {error}=await db.storage.from(bucket).upload(path,decoded.bytes,{contentType:decoded.mimeType,upsert:false});
      if(error) throw error;
      created.push(path);
      item.photo_path=path;
      delete item.dataUrl;
    }
    return await save();
  } catch(error) {
    if(created.length) await db.storage.from(bucket).remove(created);
    throw error;
  }
}

function mapBannerImages(snapshot:any, urlFor:(block:any,item:any)=>string) {
  const settings=snapshot.newsletter_settings;
  if (!settings?.banners?.length) return snapshot;
  const banners=settings.banners.map((block:any)=>({...block,items:block.items.map((item:any)=>{
    if (!item.photo_path) return item;
    const {photo_path:_,...visible}=item;
    return {...visible,photo_url:urlFor(block,item)};
  })}));
  return {...snapshot,newsletter_settings:{...settings,banners}};
}

export async function withBannerPreviews(db:any, snapshot:any) {
  const urls = new Map();
  const images=(snapshot.newsletter_settings?.banners || []).flatMap((block:any)=>block.items).filter((item:any)=>item.photo_path);
  if (!images.length) return snapshot;
  await Promise.all(images.map(async (item:any)=>{
    const {data,error}=await db.storage.from(bucket).createSignedUrl(item.photo_path,3600);
    if(error || !data?.signedUrl) throw new Error('Bannerbild konnte nicht geladen werden.');
    urls.set(item.id,data.signedUrl);
  }));
  return mapBannerImages(snapshot,(_,item)=>urls.get(item.id));
}
export async function prepareEditorialGalleries(db: any, issueId: string, article: any, input: unknown) {
  const groups = normalizeEditorialGalleries(input);
  if (article.kind !== 'free' && groups.length) throw new Error('Bildgruppen sind für freie Beiträge vorgesehen.');
  const previous = new Map((article.gallery_groups || []).flatMap((g: any) => g.images).map((image: any) => [image.id, image]));
  const created: string[] = [];
  const cleanup = async () => { if (created.length) await db.storage.from(bucket).remove(created); };
  let total = 0;
  try {
    const galleries = [];
    for (const group of groups) {
      const images = [];
      for (const image of group.images) {
        if (image.team_id) {
          const photo = await resolveEditorialTeamPhoto(db, {id:image.team_id}, null);
          if (!photo?.team_photo_path) throw new Error('Für diese Mannschaft ist kein Bild mehr hinterlegt. Bitte die Bildauswahl neu öffnen.');
          editorialTeamPhotoUrl(db, photo.team_photo_path);
          images.push({id:image.id,alt:image.alt,team_photo_path:photo.team_photo_path});
          continue;
        }
        let path;
        if (image.dataUrl) {
          const decoded = decodeEditorialCover(image.dataUrl);
          total += decoded.bytes.length;
          if (total > 30 * 1024 * 1024) throw new Error('Bitte höchstens 30 MB Bilder auf einmal speichern.');
          path = `${issueId}/${crypto.randomUUID()}.${decoded.extension}`;
          const { error } = await db.storage.from(bucket).upload(path, decoded.bytes, {contentType:decoded.mimeType,upsert:false});
          if (error) throw error;
          created.push(path);
        } else {
          const saved: any = previous.get(image.id);
          if (saved?.team_photo_path) {
            images.push({id:image.id,alt:image.alt,team_photo_path:saved.team_photo_path});
            continue;
          }
          if (!saved?.photo_path) throw new Error('Bild gehört nicht zu diesem Beitrag. Bitte erneut hochladen.');
          path = saved.photo_path;
        }
        images.push({id:image.id,alt:image.alt,photo_path:path});
      }
      galleries.push({...group,images});
    }
    return { galleries, cleanup };
  } catch(error) { await cleanup(); throw error; }
}
export async function withArticleGalleries(db: any, article: any, field = 'gallery_groups') {
  return {...article,[field]:await Promise.all((article[field] || []).map(async (group: any) => ({...group,images:await Promise.all(group.images.map(async (image: any) => {
    const {photo_path,team_photo_path,...publicImage}=image;
    if (!photo_path && !team_photo_path && publicImage.photo_url) return publicImage;
    if (team_photo_path) return {...publicImage,photo_url:editorialTeamPhotoUrl(db,team_photo_path)};
    const {data,error}=await db.storage.from(bucket).createSignedUrl(photo_path,3600);
    if(error || !data?.signedUrl) throw new Error('Galeriebild konnte nicht geladen werden.');
    return {...publicImage,photo_url:data.signedUrl};
  }))})))};
}
export async function withEditorialGalleries(db: any, snapshot: any) {
  snapshot=await withBannerPreviews(db,snapshot);
  const resolve = (articles: any[]) => Promise.all(articles.map(article => withArticleGalleries(db,article,'galleries')));
  const selection = snapshot.newsletter_selection;
  return {...snapshot,articles:await resolve(snapshot.articles),
    ...(selection ? {newsletter_selection:{...selection,articles:await resolve(selection.articles)}} : {})};
}

// Excerpts only carry permanent team photos. For delivery we also have the
// pinned newsletter version. Its uploads are reachable only once published.
export function withNewsletterGalleryImages(db: any, snapshot: any) {
  const publishedLinks = snapshot.kind === 'newsletter' && snapshot.id && Number.isInteger(snapshot.version);
  snapshot=mapBannerImages(snapshot,(block,item)=>publishedLinks
    ? `https://suite.bsvnordstern.de/newsletter/${snapshot.id}/bild/${block.id}/banner-${item.id}?version=${snapshot.version}` : '');
  function resolve(article: any) {
    return {...article,galleries:(article.galleries || []).map((group: any) => ({...group,
      images:group.images.flatMap(({id,alt,team_photo_path,photo_path,photo_url}: any) => {
        if (team_photo_path) photo_url = editorialTeamPhotoUrl(db,team_photo_path);
        else if (photo_path && publishedLinks && article.id && id) {
          photo_url = `https://suite.bsvnordstern.de/newsletter/${snapshot.id}/bild/${article.id}/${id}?version=${snapshot.version}`;
        }
        return photo_url ? [{...(id ? {id} : {}),alt,photo_url}] : [];
      }),
    }))};
  }
  const selection = snapshot.newsletter_selection;
  return {...snapshot,articles:snapshot.articles.map(resolve),
    ...(selection ? {newsletter_selection:{...selection,articles:selection.articles.map(resolve)}} : {})};
}

// The public endpoint passes only the visible, already published snapshot.
// The request never supplies a storage path.
export async function publishedNewsletterImage(db: any, snapshot: any, articleId: string, imageId: string) {
  const articles = [...snapshot.articles,...(snapshot.newsletter_selection?.articles || [])];
  const article = articles.find(item => item.id === articleId);
  const block = snapshot.newsletter_settings?.banners?.find((block:any)=>block.id===articleId);
  const image = block?.items.find((item:any)=>'banner-'+item.id===imageId)
    || article?.galleries?.flatMap((group: any) => group.images).find((item: any) => item.id === imageId);
  if (!image?.photo_path) return null;
  const {data,error} = await db.storage.from(bucket).createSignedUrl(image.photo_path,3600);
  if (error || !data?.signedUrl) throw new Error('Galeriebild konnte nicht geladen werden.');
  return data.signedUrl;
}
