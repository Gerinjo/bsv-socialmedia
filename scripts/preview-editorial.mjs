#!/usr/bin/env node
import { renderNewsletterUnsubscribePage } from "../src/newsletter-unsubscribe.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import {load as loadCalendarHtml} from 'cheerio';
import {loadNewsletterCalendar} from '../src/newsletter-calendar.mjs';
import { isSuiteRoutePath } from '../src/suite-navigation.mjs';

import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {renderTrainerContractPdf,annotateTrainerContractPdf} from '../src/trainer-contract-pdf.mjs';

const root = new URL("../", import.meta.url);
const port = Number(process.env.PREVIEW_PORT || 4173);
async function previewHtml() {
  let html = await readFile(new URL(".preview/index.html", root), "utf8");
  const sdkImport =
    "import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';";
  const apiFunction =
    /    async function api\(method='GET', body, query\)\{[\s\S]*?\n    \}/;
  if (!html.includes(sdkImport) || !apiFunction.test(html))
    throw new Error(
      "Die Vorschau muss an den geänderten App-Einstieg angepasst werden.",
    );
  html = html
    .replaceAll("https://suite.bsvnordstern.de/brand/headers/", "/brand/headers/")
    .replaceAll("https://bsvnordstern.de/images/verein/wappen/bsv-nordstern.png", "/preview-club-crest.png")
    .replace(
      sdkImport,
      "import { createClient, editorialPreviewApi, suitePreviewLogin } from '/preview-api.mjs';",
    )
    .replace(
      apiFunction,
      "    async function api(method='GET', body, query){ return editorialPreviewApi(method, body, query); }",
    )
    .replace(
      "<main>",
      '<div style="margin:0 auto 16px;padding:12px 18px;max-width:1648px;background:#fef3d5;color:#6b4400;border-radius:12px;font-size:14px" role="note"><strong>Lokale Vorschau mit Beispieldaten</strong> · Änderungen bleiben in diesem Browser gespeichert. KI und Live-Sportdaten sind hier deaktiviert.</div><main>',
    );
  html=html.replace(/const response=await fetch\(apiUrl\.replace\('social-media-admin-api','suite-auth'\),[\s\S]*?result=await supabase\.auth\.setSession\(tokens\);/, "const tokens=await suitePreviewLogin(identity,password);result=await supabase.auth.setSession(tokens);");
  html=html.replace('<main>', '<main><p role="note">Lokale Suite-Vorschau · <a href="/?previewUser=trainer">Trainer</a> · <a href="/?previewUser=kasse">Kasse</a> · <a href="/?previewUser=jugend">Jugendleitung</a> · <a href="/?previewUser=admin">Super-Admin</a> · <a href="/?previewUser=login">Login testen</a><br>Login: mustm / kassw / beisj / admin · Startpasswort: bsv1956 · Nur Beispieldaten, keine E-Mails.</p>');
  return html;
}
const files = new Map([
  ['/club-events-model.mjs','src/club-events.mjs'],
  ['/preview-club-events.mjs','admin-site/preview/club-events.mjs'],

  ['/preview-club-crests.mjs','admin-site/preview/club-crests.mjs'],
  ['/resources-model.mjs','src/resources.mjs'],
  ['/preview-resources.mjs','admin-site/preview/resources.mjs'],
  ['/hall-training-model.mjs','src/hall-training.mjs'],
  ['/preview-hall-training.mjs','admin-site/preview/hall-training.mjs'],
  ['/editorial-contacts.mjs','src/editorial-contacts.mjs'],
  ['/employee-management.mjs','src/employee-management.mjs'],
  ['/preview-suite-activity.mjs','admin-site/preview/suite-activity.mjs'],
  ['/preview-suite-users.mjs','admin-site/preview/suite-users.mjs'],
  ['/preview-trainer-seed.mjs','admin-site/preview/trainer-seed.mjs'],
  ['/trainer-management-model.mjs','src/trainer-management.mjs'],
  ['/employee-role-seed.json','config/employee-role-seed.json'],
  ['/trainer-team-roles.mjs','src/trainer-team-roles.mjs'],
  ['/trainer-compensation-model.mjs','src/trainer-compensation.mjs'],
  ['/preview-trainer-finances.mjs','admin-site/preview/trainer-finances.mjs'],
  ['/preview-trainer-compensation.mjs','admin-site/preview/trainer-compensation.mjs'],
  ['/preview-trainer-contract-portal.mjs','admin-site/preview/trainer-contract-portal.mjs'],
  ['/trainer-contract-portal-model.mjs','src/trainer-contract-portal.mjs'],
  ['/preview-trainer-contracts.mjs','admin-site/preview/trainer-contracts.mjs'],
  ['/trainer-contracts-model.mjs','src/trainer-contracts.mjs'],
  ['/trainer-personal-data.mjs','src/trainer-personal-data.mjs'],
  ['/trainer-contract-document.mjs','src/trainer-contract-document.mjs'],
  ['/trainer-contracts.mjs','src/trainer-contracts.mjs'],
  ['/trainer-compensation.mjs','src/trainer-compensation.mjs'],
  ['/employee-management-model.mjs','src/employee-management.mjs'],
  ['/preview-employee-management.mjs','admin-site/preview/employee-management.mjs'],
  ['/preview-trainer-management.mjs','admin-site/preview/trainer-management.mjs'],
  ['/suite-access.mjs','src/suite-access.mjs'],
  ['/suite-brand.mjs','src/suite-brand.mjs'],
  ['/brand-themes.mjs','src/brand-themes.mjs'],
  ['/brand-theme-assets.mjs','src/brand-theme-assets.mjs'],
  ['/brand-theme-versions.mjs','src/brand-theme-versions.mjs'],
  ['/preview-cashbook.mjs','admin-site/preview/cashbook.mjs'],
  ['/cashbook-model.mjs','src/cashbook.mjs'],
  ['/suite-members.mjs','src/suite-members.mjs'],
  ["/preview-referee-expenses.mjs", "admin-site/preview/referee-expenses.mjs"],
  ["/referee-expense-model.mjs", "src/referee-expenses.mjs"],
  ["/referee-model.mjs", "src/referees.mjs"],
  ["/preview-referees.mjs", "admin-site/preview/referees.mjs"],
  ["/newsletter-unsubscribe.mjs", "src/newsletter-unsubscribe.mjs"],
  ['/photo-preview.mjs','admin-site/photo-preview.mjs'],
  ['/photo-preview.css','admin-site/photo-preview.css'],
  ['/newsletter-template.html','templates/newsletter.html'],
  ['/preview-newsletter-sponsors.mjs','admin-site/preview/newsletter-sponsors.mjs'],
  ["/club-email.mjs", "src/club-email.mjs"],
  ["/editorial-format.mjs", "src/editorial-format.mjs"],
  ["/newsletter.mjs", "src/newsletter.mjs"],
  ["/newsletter-banners.mjs", "src/newsletter-banners.mjs"],
  ["/newsletter-visibility.mjs", "src/newsletter-visibility.mjs"],
  ["/christmas-header.mjs", "src/christmas-header.mjs"],
  ['/stadium-layout.mjs','src/stadium-layout.mjs'],
  ['/stadium-calendar.mjs','src/stadium-calendar.mjs'],
  ['/newsletter-sports.mjs','src/newsletter-sports.mjs'],
  ['/newsletter-stadium-cover.mjs','src/newsletter-stadium-cover.mjs'],
  ['/newsletter-delivery.mjs','src/newsletter-delivery.mjs'],
  ['/newsletter-recipients.mjs','src/newsletter-recipients.mjs'],
  ["/newsletter-example.mjs", "src/newsletter-example.mjs"],
  ["/preview-team-photos.mjs", "admin-site/preview/team-photos.mjs"],
  ["/preview-people.mjs", "admin-site/preview/people.mjs"],
  ["/editorial-people.mjs", "src/editorial-people.mjs"],
  ["/preview-sponsors.mjs", "admin-site/preview/sponsors.mjs"],
  ["/preview-sports.mjs", "admin-site/preview/sports.mjs"],
  ["/editorial-sports-format.mjs", "src/editorial-sports-format.mjs"],
  ["/preview-api.mjs", "admin-site/preview/api.mjs"],
  ["/editorial-publication.mjs", "src/editorial-publication.mjs"],
  ["/stadium-reader.mjs", "src/stadium-reader.mjs"],
  ["/stadium-reader-assets.mjs", "src/stadium-reader-assets.mjs"],
  ["/editorial-model.mjs", "src/editorial.mjs"],
  ["/editorial-calendar.mjs", "src/editorial-calendar.mjs"],
]);
const server = createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; worker-src 'self' blob:; manifest-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: http://localhost:${port} http://127.0.0.1:${port} https://bsvnordstern.de https://gerinjo.github.io; connect-src 'self' https://cdn.jsdelivr.net; frame-src blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
  );
  if(request.method==='POST'&&new URL(request.url,'http://localhost').pathname==='/preview-contract-merge'){
    try{let raw='';for await(const chunk of request){raw+=chunk;if(raw.length>16000000)throw new Error('Too large');}const files=JSON.parse(raw),out=await PDFDocument.create();for(const file of files){const input=await PDFDocument.load(Buffer.from(file.base64,'base64'));for(const page of await out.copyPages(input,input.getPageIndices()))out.addPage(page);}response.setHeader('Content-Type','application/json');response.end(JSON.stringify({mime:'application/pdf',filename:'BSV-Vertragsunterlagen.pdf',base64:Buffer.from(await out.save()).toString('base64')}));}catch{response.writeHead(400);response.end();}return;
  }
  if(request.method==='POST'&&new URL(request.url,'http://localhost').pathname==='/preview-contract-pdf'){
    try{
      let raw='';for await(const chunk of request){raw+=chunk;if(raw.length>16000000)throw new Error('Too large');}
      const {pages,options,baseFile,signatures}=JSON.parse(raw),deps={PDFDocument,rgb,fontkit,regularBytes:await readFile(new URL('brand/fonts/NotoSans-Regular.ttf',root)),boldBytes:await readFile(new URL('brand/fonts/NotoSans-Black.ttf',root))},bytes=baseFile?await annotateTrainerContractPdf(Buffer.from(baseFile.base64,'base64'),pages,signatures||[],deps,options):await renderTrainerContractPdf(pages,deps,options);
      response.setHeader('Content-Type','application/json');response.end(JSON.stringify({mime:'application/pdf',filename:'BSV-Vertrag-Vorschau.pdf',base64:Buffer.from(bytes).toString('base64')}));
    }catch{response.writeHead(400);response.end();}return;
  }
  if (request.method !== "GET") {
    response.writeHead(405);
    response.end();
    return;
  }
  const path = new URL(request.url, "http://localhost").pathname;
  try {
    if (path === '/preview-newsletter-calendar') {
      response.setHeader('Content-Type','application/json');
      response.end(JSON.stringify(await loadNewsletterCalendar({load:loadCalendarHtml})));
      return;
    }
    if (path === '/preview-club-crest.png') {response.setHeader('Content-Type','image/png');response.end(await readFile(new URL('admin-site/assets/bsv-nordstern.png',root)));return;}
    if (path === '/newsletter/abmelden') {
      response.setHeader('Content-Type','text/html; charset=utf-8');
      response.setHeader('Referrer-Policy','no-referrer');
      response.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; frame-src about:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
      response.end(renderNewsletterUnsubscribePage({
        background:'data:image/png;base64,'+(await readFile(new URL('admin-site/assets/email-header-organic.png',root))).toString('base64'),
        crest:'data:image/png;base64,'+(await readFile(new URL('admin-site/assets/bsv-nordstern.png',root))).toString('base64'),
      }));
      return;
    }
    if (/^\/preview-team-photos\/[a-z0-9-]+\.(png|jpe?g|webp)$/.test(path)) {
      const extension=path.split('.').pop();
      response.setHeader('Content-Type',extension==='jpg'||extension==='jpeg'?'image/jpeg':'image/'+extension);
      response.end(await readFile(new URL('admin-site/preview/team-photos/'+path.split('/').pop(),root)));
      return;
    }
    if (/^\/preview-people\/[a-z0-9-]+\.(png|jpe?g|webp)$/.test(path)) {
      const extension = path.split('.').pop();
      response.setHeader('Content-Type', extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : 'image/' + extension);
      response.end(await readFile(new URL('admin-site/preview/people/' + path.split('/').pop(), root)));
      return;
    }
    if (/^\/preview-artwork\/[a-z0-9-]+-[a-f0-9]{12}\.svg$/.test(path)) {
      response.setHeader('Content-Type', 'image/svg+xml');
      response.end(await readFile(new URL('supabase/functions/_shared/sponsor-artwork/' + path.split('/').pop(), root)));
      return;
    }
    if (/^\/preview-sponsors\/[a-z0-9-]+\.png$/.test(path)) {
      response.setHeader('Content-Type', 'image/png');
      response.end(await readFile(new URL('admin-site/preview/sponsors/' + path.split('/').pop(), root)));
      return;
    }
    if (/^\/newsletter\/[a-z0-9-]+$/.test(path)) {
      response.setHeader('Content-Type','text/html; charset=utf-8');
      response.end(`<!doctype html><html lang="de"><meta charset="utf-8"><title>Newsletter</title><body><p id="message">Newsletter wird geladen …</p><script type="module">import {editorialPreviewPublication} from '/preview-api.mjs';import {renderNewsletterReader} from '/newsletter.mjs';import {createSuitePhotoPreview} from '/photo-preview.mjs';try{const snapshot=await editorialPreviewPublication(location.pathname.split('/').pop(),new URLSearchParams(location.search).get('version'));if(snapshot.kind!=='newsletter')throw new Error('Newsletter nicht gefunden.');const template=await (await fetch('/newsletter-template.html')).text();document.open();document.write(renderNewsletterReader(snapshot,template,{stadiumOrigin:location.origin}));document.close();createSuitePhotoPreview({window,document,styleText:await (await fetch('/photo-preview.css')).text()});}catch(error){document.querySelector('#message').textContent=error.message;}</script></body></html>`);
      return;
    }
    if (/^\/stadionheft\/[a-z0-9-]+$/.test(path)) {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(
        `<!doctype html><html lang="de"><meta charset="utf-8"><title>Stadionheft</title><body><p id="message">Ausgabe wird geladen …</p><script type="module">import {editorialPreviewPublication} from '/preview-api.mjs';import {renderEditorialMagazine} from '/stadium-reader.mjs';try{const html=renderEditorialMagazine(await editorialPreviewPublication(location.pathname.split('/').pop(),new URLSearchParams(location.search).get('version')),false);document.open();document.write(html);document.close();}catch(error){document.querySelector('#message').textContent=error.message;}</script></body></html>`,
      );
      return;
    }
    if (path === '/preview-referee-receipt.png') {
      response.setHeader('Content-Type','image/png');response.end(await readFile(new URL('admin-site/preview/receipt-example.png',root)));return;
    }
    if (path.startsWith('/kassenbuch/') || path.startsWith('/brand/themes/') || path.startsWith('/brand/headers/') || path.startsWith('/brand/banners/') || path === '/suite-sw.js') {
      const assets=JSON.parse(await readFile(new URL('.preview/cashbook-assets.json',root),'utf8'));
      const asset=assets[path];if(asset){response.setHeader('Content-Type',asset.type);response.end(asset.base64?Buffer.from(asset.body,'base64'):asset.body);return;}
    }

    if (/^\/schiedsrichter\/?$/.test(path)) {
      let html = await readFile(new URL('.preview/schiedsrichter.html', root), 'utf8');
      html = html.replace(/async function coachApi\(body\) \{[\s\S]*?\n\}/, "import { refereePreviewApi as coachApi } from '/preview-referees.mjs';");
      html = html.replace('<main>', '<main><p role="note"><strong>Lokale Vorschau mit Beispieldaten</strong> · Alex Beispiel · Geburtsdatum 01.01.1980 · <a href="/preview-referee-receipt.png" download="demo-quittung.png">Beispielquittung herunterladen</a></p>');
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(html);
      return;
    }
    if (isSuiteRoutePath(path)) {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(await previewHtml());
      return;
    }
    const file = files.get(path);
    if (!file) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    response.setHeader("Content-Type", path.endsWith(".html") ? "text/html; charset=utf-8" : path.endsWith(".css") ? "text/css; charset=utf-8" : "application/javascript; charset=utf-8");
    response.end(await readFile(new URL(file, root)));
  } catch (error) {
    response.writeHead(500);
    response.end("Die Vorschau konnte nicht geladen werden.");
    console.error(error.message);
  }
});
server.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${port} ist bereits belegt. Nutze PREVIEW_PORT=4174 npm run preview.`
      : error.message,
  );
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () =>
  console.log(
    `Redaktionsvorschau: http://localhost:${port}\nBeispieldaten werden lokal im Browser gespeichert. Beenden mit Strg+C.`,
  ),
);
