import {withEditorialContacts} from '../_shared/editorial-contacts.ts';
import {loadNewsletterStadiumCover} from '../_shared/newsletter-stadium.ts';
import { withEditorialTeamPhotos } from '../_shared/editorial-team-photo.ts';
import { publishedNewsletterImage, withEditorialGalleries } from '../_shared/editorial-galleries.ts';
import { withEditorialPeople } from '../_shared/editorial-people.ts';
import { withSupabase } from "npm:@supabase/server@1.4.1";
import { withEditorialAdvertising } from '../_shared/editorial-advertising.ts';
import { newsletterLayoutHidden, newsletterVisibleSnapshot } from '../../../src/newsletter-visibility.mjs';
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "apikey, authorization, content-type",
  "cache-control": "no-store",
};
const handler = withSupabase(
  { auth: "publishable" },
  async (request, context) => {
    if (request.method !== "GET")
      return Response.json(
        { error: "method_not_allowed" },
        { status: 405, headers },
      );
    const params = new URL(request.url).searchParams;
    const id = params.get("id") || "";
    if (!/^[0-9a-f-]{36}$/i.test(id))
      return Response.json({ error: "not_found" }, { status: 404, headers });
    const kind = params.get('kind') || 'stadium';
    if (!['stadium','newsletter'].includes(kind)) return Response.json({error:'not_found'},{status:404,headers});
    const version = params.get('version');
    if (params.has('image') && (kind !== 'newsletter' || !version || !params.get('article'))) {
      return Response.json({error:'not_found'},{status:404,headers});
    }
    if (version !== null && (!/^[1-9][0-9]{0,9}$/.test(version) || Number(version) > 2147483647)) return Response.json({error:'not_found'},{status:404,headers});
    let query = context.supabaseAdmin
      .from("editorial_publications")
      .select("snapshot")
      .eq("issue_id", id).eq("snapshot->>kind",kind);
    if (version !== null) query = query.eq("issue_version", Number(version));
    const {data,error} = await query
      .order("issue_version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error)
      return Response.json(
        { error: "publication_unavailable" },
        { status: 503, headers },
      );
    if (!data)
      return Response.json({ error: "not_found" }, { status: 404, headers });
    const publication = data as {
      snapshot: { cover_path: string; [key: string]: unknown };
    };
    const { cover_path, ...snapshot } = kind === 'newsletter' ? newsletterVisibleSnapshot(publication.snapshot) : publication.snapshot;
    if (params.has('image')) {
      try {
        const url = await publishedNewsletterImage(context.supabaseAdmin,snapshot,params.get('article') || '',params.get('image') || '');
        return url ? Response.json({url},{headers}) : Response.json({error:'not_found'},{status:404,headers});
      } catch {
        return Response.json({error:'image_unavailable'},{status:503,headers});
      }
    }
    let coverUrl = null;
    if (cover_path) {
      const {data:cover,error:coverError} = await context.supabaseAdmin.storage.from('editorial-covers').createSignedUrl(cover_path,3600);
      if (coverError || !cover?.signedUrl) return Response.json({error:'cover_unavailable'},{status:503,headers});
      coverUrl = cover.signedUrl;
    }
    try {
      const newsletterCover = kind === 'newsletter' && !newsletterLayoutHidden(snapshot,'block:stadium')
        ? {newsletter_stadium_cover:await loadNewsletterStadiumCover(context.supabaseAdmin,(snapshot.newsletter_settings as any)?.stadiumIssue || '')} : {};
      return Response.json(
        await withEditorialContacts(context.supabaseAdmin, await withEditorialTeamPhotos(context.supabaseAdmin, await withEditorialGalleries(context.supabaseAdmin, await withEditorialPeople(context.supabaseAdmin, await withEditorialAdvertising(context.supabaseAdmin, { ...snapshot, ...newsletterCover, cover_url: coverUrl }))))),
        { headers },
      );
    } catch {
      return Response.json({ error: 'advertising_unavailable' }, { status: 503, headers });
    }
  },
);
export default {
  fetch: (request: Request) =>
    request.method === "OPTIONS"
      ? new Response(null, { status: 204, headers })
      : handler(request),
};
