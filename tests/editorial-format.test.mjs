import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from 'cheerio';
import { editorialBlocks, editorialBodyHtml, editorialContent, editorialDelta, editorialFormat, editorialInline } from '../src/editorial-format.mjs';
import { rewriteEditorialArticle } from '../src/editorial.mjs';
import { renderEditorialNewsletter, renderNewsletterReader, newsletterWordCount } from '../src/newsletter.mjs';
import { paginateEditorial } from '../src/stadium-magazine/editorial-layout.mjs';

const template = await readFile(new URL('../templates/newsletter.html',import.meta.url),'utf8');

test('plain text and formatting round-trip including emoji, blank lines, combined styles and final list marker', () => {
  const ops = [
    {insert:'⚽ ÄÖß',attributes:{bold:true,italic:true,underline:true}},
    {insert:'\n\nErster Punkt'}, {insert:'\n',attributes:{list:'bullet'}},
    {insert:'Nächster Punkt'}, {insert:'\n',attributes:{list:'ordered'}},
  ];
  const article = editorialContent(ops);
  assert.equal(article.body, '⚽ ÄÖß\n\nErster Punkt\nNächster Punkt');
  assert.equal(newsletterWordCount(article.body),6);
  assert.deepEqual(editorialDelta(article.body,article.body_format).ops,ops);
  assert.deepEqual(editorialContent(editorialDelta(article.body,article.body_format).ops),article);
  assert.equal(editorialBodyHtml(editorialBlocks(article.body,article.body_format),String),
    '<p><strong><em><u>⚽ ÄÖß</u></em></strong></p><ul><li>Erster Punkt</li></ul><ol><li>Nächster Punkt</li></ol>');
  for (const body of ['', 'Blau\n\ngrün\n', 'Text ohne Format']) {
    assert.deepEqual(editorialContent(editorialDelta(body).ops),{body,body_format:[]});
  }
});

test('rejects overlaps, out-of-bounds, broken emoji, markup, non-line lists and embedded images',()=>{
  for (const ranges of [false,{},[[0,0,'b']],[[0,2,'b'],[1,2,'u']],[[0,8,'b']],[[0,1,'b']],[[0,2,'<script>']],[[0,2,'bullet']],[[2,3,'b']],[[1.5,2,'u']]]) {
    assert.throws(()=>editorialFormat('💚\n',ranges),/Formatierung|formatierung/);
  }
  assert.throws(()=>editorialContent([{insert:{image:'x'}}]),/nur Text/);
});

test('newsletter clips a formatted list in mid-item, keeps numbering out of word count and escapes pasted markup',()=>{
  const text = '<img> ' + Array.from({length:25},(_,i)=>'Wort'+(i+1)).join(' ');
  const article = editorialContent([{insert:'  Team'}, {insert:'\n',attributes:{list:'ordered'}},
    {insert:text,attributes:{bold:true}}, {insert:'\n',attributes:{list:'ordered'}}]);
  const issue = {kind:'newsletter',title:'Verein',publishes_on:'2026-10-01',newsletter_settings:{maxWords:20},
    articles:[{...article,title:'Termine',status:'ready',id:'test'}]};
  const mail = renderEditorialNewsletter(issue,template,{preview:false});
  const $ = load(mail.html), content=$('[data-newsletter-text]');
  assert.equal(content.find('ol li').length,2);
  assert.equal(content.find('img').length,0);
  assert.equal(content.find('li strong').text(),text.split(' ').slice(0,19).join(' '));
  assert.equal(content.find('li').last().text().endsWith('Wort18…'),true);
  assert.match(mail.text,/1\. Team\n2\. <img> Wort1/);
  assert.ok(!mail.text.includes('Wort19'));
  const full = load(renderNewsletterReader(issue,template));
  assert.equal(full('[data-newsletter-text] ol li strong').text(),text);
});

test('stadium pagination preserves the exact formatted words across page breaks',()=>{
  const text = 'Spieltag '.repeat(130).trim();
  const blocks = editorialBlocks(text,[[20,1100,'bu']]);
  const pages = paginateEditorial([{id:'match',blocks}],[],page=>page.blocks.reduce((n,b)=>n+b.text.length*4,0));
  assert.ok(pages.length > 1);
  const fragments = pages.flatMap(page=>page.blocks);
  assert.equal(fragments.map(b=>b.text).join(''),text);
  const html = fragments.map(b=>editorialInline(b,String)).join('');
  assert.equal(load(html)('strong u').text(),text.slice(20,1100));
});

test('rewrite accepts only the original fragment structure and adjusts ranges for corrected text',async()=>{
  const article = editorialContent([{insert:'Wir '},{insert:'spilen',attributes:{bold:true}},{insert:'\n',attributes:{list:'bullet'}}]);
  const revise = parts=>rewriteEditorialArticle({text:article.body, title:'Test', kind:'stadium', apiKey:'test',model:'test',
    fetchImpl:async(_url,options)=>{
      assert.deepEqual(JSON.parse(JSON.parse(options.body).messages[1].content).fragments,['Wir','spilen']);
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(parts)}}]});
    }},article.body_format);
  assert.deepEqual(await revise(['Wir','spielen']),{body:'Wir spielen',body_format:[[4,11,'b'],[11,12,'bullet']]});
  for (const response of [['Wir'],['Wir',''],['Wir','spielen\n!'],{}]) await assert.rejects(revise(response),/Formatierung/);
});

test('emphasis within a URL leaves one complete newsletter link',()=>{
  const body='https://bsvnordstern.de/camp';
  const issue={kind:'newsletter',title:'Verein',publishes_on:'2026-10-01',articles:[
    {title:'Termine',status:'ready',body,body_format:[[8,20,'b']]}]};
  const $=load(renderEditorialNewsletter(issue,template).html);
  assert.equal($('[data-newsletter-text] a').attr('href'),body);
  assert.equal($('[data-newsletter-text] a strong').text(),'bsvnordstern');
});
