import {toggleTheme} from './theme.mjs';
import {searchTools} from '../src/ui/tool-search.ts';
import { catalogDirections as directions, directionPath } from '../src/directions.ts';
// Targeted shared-UI checks. Run component checks independently of a production build:
 // node qa/d6-shared-ui.mjs --static-only
 // After npm run build: node qa/d6-shared-ui.mjs (one Chromium, no PDF processing).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, extname, sep } from 'node:path';
import { getLocale, SUPPORT_DONATE_URL, localizedToolPath } from '../src/i18n.ts';
import { documentCatalogItems, documentFaq, catalogContent, renderDocumentHtml } from '../src/documents/catalog.ts';
import { photoCatalogItems, renderPhotoCatalogSections } from '../src/ui/catalog.ts';
import { catalogMatches, faqBody } from '../src/ui/catalog-components.ts';
import { renderHeader, renderFooter } from '../src/ui/shell.ts';
import { documentsPath, documentToolPath } from '../src/documents/registry.ts';
import { base } from '../scripts/base.mjs';

const expected=['pdf-merge','pdf-compress','photo-to-pdf','pdf-split'];
const count=(html,re)=>(html.match(re)??[]).length;
const hrefs=html=>[...html.matchAll(/<a class="tool-card (?:feat-card|compact-tile)" href="([^"]+)"/g)].map(m=>m[1]);
const template=await readFile(new URL('../documents.html',import.meta.url),'utf8');
let passed=0;
function pass(name){passed++;console.log('PASS D6.2 '+name);}
for(const b of ['/','/image-tools/'])for(const lang of ['ru','en']){
 const docs=documentCatalogItems(lang,b),photos=photoCatalogItems(lang,b),featured=docs.filter(x=>x.featured),compact=docs.filter(x=>!x.featured);
 assert.deepEqual(featured.map(x=>x.id),expected);assert.equal(compact.length,10);assert.equal(compact[0].id,'pdf-to-images');assert(compact.some(x=>x.id==='pdf-protect'));assert.equal(new Set(docs.map(x=>x.href)).size,14);
 assert.equal(photos.length,12);assert.equal(photos.filter(x=>x.featured).length,4);
 assert.equal(docs.find(x=>x.id==='photo-to-pdf').href,b.slice(0,-1)+localizedToolPath('photo-to-pdf',lang));
 const html=catalogContent(lang,b);
 assert.deepEqual(hrefs(html).slice(0,4),featured.map(x=>x.href));assert.equal(new Set(hrefs(html)).size,14);
 assert.equal(count(html,/class="tool-card feat-card"/g),4);assert.equal(count(html,/class="tool-card compact-tile"/g),10);
 assert.equal(count(renderPhotoCatalogSections(lang,b),/class="tool-card feat-card"/g),4);
 pass(b+' '+lang+' catalog order, links and cardinality');
 const filtered=catalogMatches(docs,'security','',lang);
 assert.equal(filtered.showFeatured,false);assert.deepEqual(filtered.visible.map(x=>x.id).sort(),['pdf-protect','pdf-unlock']);
 assert.equal(catalogMatches(docs,'all','__no_matches__',lang).matches.length,0);
 assert(catalogMatches(docs,'all',docs[0].title.toUpperCase(),lang).matches.some(x=>x.id==='pdf-merge'));
 assert.equal(catalogMatches(docs,'all','',lang).visible.length,10);
 pass(b+' '+lang+' shared search/category model');
 const docHtml=renderDocumentHtml(template,lang,b,'https://tools.goldlexx.ru');
 const toolHtml=renderDocumentHtml(template,lang,b,'https://tools.goldlexx.ru','pdf-merge');
 assert.equal(count(docHtml,/<details class="u-faq__item">/g),6);
 assert(docHtml.includes(faqBody(getLocale(lang).faqTitle,documentFaq[lang],'home-faq-title')));
 assert(docHtml.includes(lang==='ru'?'с потерями качество может снижаться':'lossy JPEG compression, quality may decrease'));
 assert.equal(count(faqBody(getLocale(lang).faqTitle,getLocale(lang).homeFaq),/<details class="u-faq__item">/g),getLocale(lang).homeFaq.length);
 for(const h of [docHtml,toolHtml]){assert(h.includes('Content-Security-Policy'));assert(h.includes('no-referrer'));assert(h.includes('GOLDLEXX TOOLS'));assert(h.includes(SUPPORT_DONATE_URL));assert(!h.includes('id="privacy-settings-btn"'));assert(!h.includes('shared-header-slot'));assert(!h.includes('shared-footer-slot'));assert(!h.includes('<!--DOCUMENT_'));}
 assert(toolHtml.includes('id="tool-title"'));assert(toolHtml.includes('data-document-tool="pdf-merge"'));
 pass(b+' '+lang+' static FAQ and private pages');
 for(const dir of directions){const shell=renderHeader(lang,b,dir.id);assert.equal(count(shell,/id="theme-toggle"/g),1);assert.equal(count(shell,/id="mobile-menu-toggle"/g),1);assert.equal(count(shell,/aria-current="true"/g),2);}
 for(const privateView of [false,true]){const footer=renderFooter(lang,b,privateView);assert(footer.includes('GOLDLEXX TOOLS'));assert.equal(count(footer,/id="support-link"/g),1);assert(footer.includes('href="'+SUPPORT_DONATE_URL+'" target="_blank" rel="noopener noreferrer"'));assert.equal(footer.includes('id="privacy-settings-btn"'),!privateView);assert(footer.includes('href="'+b.slice(0,-1)+documentsPath(lang)+'"'));assert(footer.includes('href="'+b.slice(0,-1)+directionPath('images',lang)+'"'));assert(!/href="[^"]*\/(?:video|audio)\//.test(footer));}
 pass(b+' '+lang+' shared header/footer and no unreleased links');
}
assert.equal(faqBody('<Q>',[['<script>','x & y']]),'<details class="u-faq__group"><summary>&lt;Q&gt;</summary><div class="u-faq__list"><details class="u-faq__item"><summary>&lt;script&gt;</summary><p>x &amp; y</p></details></div></details>');
pass('FAQ escapes markup');
assert.deepEqual(searchTools('ru','/','склеить pdf').map(x=>x.id),['pdf-merge']);
assert.equal(searchTools('en','/','HEIC').some(x=>x.id==='heic-to-jpg'),true);
assert.equal(searchTools('en','/','').length,25);
pass('global search matches names, synonyms and formats');
if(process.argv.includes('--static-only')){console.log('D6.2 component checks: '+passed+' PASS');process.exit(0);}
const { chromium }=await import('playwright');
const dist=resolve('dist'),mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.woff2':'font/woff2','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png','.txt':'text/plain; charset=utf-8','.json':'application/json','.xml':'application/xml'};
const server=createServer(async(req,res)=>{try{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;if(req.method!=='GET'||!pathname.startsWith(base))return res.writeHead(404).end();
 const target=resolve(dist,'./'+decodeURIComponent(pathname.slice(base.length))+(pathname.endsWith('/')?'index.html':''));
 if(!target.startsWith(dist+sep))return res.writeHead(404).end();
 const data=await readFile(target);res.writeHead(200,{'Content-Type':mime[extname(target)]??'application/octet-stream','Cache-Control':'no-store'}).end(data);
 }catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,prefix=origin+base.slice(0,-1);
let browser,ctx;
try{
 browser=await chromium.launch();
 ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});
 const external=[],errors=[];let privatePage=false;
 await ctx.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();external.push(r.request().url());return r.abort();});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
 for(const lang of ['ru','en']){
  const photo=directionPath('images',lang),docs=documentsPath(lang);
  for(const [rel,isPrivate,workspace] of [[photo,false,false],[docs,true,false],[localizedToolPath('photo-to-pdf',lang),true,true],[documentToolPath('pdf-merge',lang),true,true]]){
   privatePage=isPrivate;external.length=0;errors.length=0;
   // Photo QA starts without analytics consent. Private routes retain prior consent.
   if(!isPrivate&&page.url().startsWith(origin))await page.evaluate(()=>localStorage.removeItem('image-tools.analytics-consent.v1'));
   assert.equal((await page.goto(prefix+rel)).status(),200);
   if(isPrivate){await page.evaluate(()=>localStorage.setItem('image-tools.analytics-consent.v1','allowed'));await page.reload();}
   await page.locator('.site-footer #support-link').waitFor({state:'attached'});
   if(workspace)await page.locator(rel.includes('photo-to-pdf')?'#tool-file-input':'[data-doc-input]').waitFor({state:'attached'});
   else if(isPrivate)await page.locator('#document-categories button').first().waitFor();
   else await page.locator('#u-cat-tabs button').first().waitFor();
   assert.equal(await page.locator('html').getAttribute('lang'),lang);
   assert.equal(await page.locator('#support-link').getAttribute('href'),SUPPORT_DONATE_URL);
   // Test actual colors, including intermediate frames of a theme switch. Do not
   // hide failures by waiting for the transition to finish or disabling motion.
   const support=page.locator('#support-link');
   const sampleSupport=async(label,switchTheme=false)=>{
    const samples=await support.evaluate(async (el,switchTheme)=>{
     const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);
     const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
     if(switchTheme)document.getElementById('theme-toggle').click();
     const result=[];for(let i=0;i<12;i++){
      const fg=getComputedStyle(el.querySelector('#support-link-text')).color,bg=getComputedStyle(el).backgroundColor;
      const a=lum(rgb(fg)),b=lum(rgb(bg));result.push({fg,bg,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)});
      if(i<11)await new Promise(r=>requestAnimationFrame(r));
     }return result;
    },switchTheme);
    assert(samples.every(s=>s.ratio>=4.5),label+' '+JSON.stringify(samples));
   };
   assert.equal(await page.locator('#privacy-settings-btn').count(),isPrivate?0:1);
   if(isPrivate){assert.equal(await page.evaluate(()=>typeof window.ym),'undefined');assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').count(),1);}
   for(const width of [320,1440])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:900});
    if(await page.locator('html').getAttribute('data-theme')!==theme)await toggleTheme(page);
    assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),rel+' '+width+' '+theme);
    assert(await support.isVisible());
    await support.scrollIntoViewIfNeeded();
    await support.hover();await sampleSupport(rel+' '+width+' '+theme+' hover');
    // Keep the pointer over the support link during actual theme switches.
    await sampleSupport(rel+' '+width+' '+theme+' switched while hovered',true);
    await sampleSupport(rel+' '+width+' '+theme+' switched back',true);
    await page.mouse.move(0,0);await support.focus();await sampleSupport(rel+' '+width+' '+theme+' focus');
    await sampleSupport(rel+' '+width+' '+theme+' unhovered theme switch',true);
    await sampleSupport(rel+' '+width+' '+theme+' unhovered switch back',true);
    assert(await support.evaluate(el=>el.getBoundingClientRect().height>= (innerWidth<=480?44:34)));
    if(width===320){const toggle=page.locator('#mobile-menu-toggle');await toggle.click();assert.equal(await toggle.getAttribute('aria-expanded'),'true');await page.keyboard.press('Escape');assert.equal(await toggle.getAttribute('aria-expanded'),'false');}
   }
   if(!workspace&&isPrivate){
    const cards=page.locator('#documents-featured .feat-card');
    const ordered=documentCatalogItems(lang,base).filter(x=>x.featured).map(x=>x.href);
    assert.deepEqual(await cards.evaluateAll(a=>a.map(x=>x.getAttribute('href'))),ordered);
    assert.equal(await page.locator('#documents-catalog .fast-chip').count(),0);
    assert.equal(await page.locator('#documents-compact .compact-tile').count(),10);
    await page.locator('#document-categories [data-cat="security"]').click();assert.equal(await page.locator('#documents-compact .compact-tile').count(),2);assert(await page.locator('#documents-featured').isHidden());
    await page.locator('#tool-search-toggle').click();await page.locator('#global-tool-search').fill('__no_matches__');assert.equal(await page.locator('#tool-search-dialog .search-result').count(),0);await page.locator('#global-tool-search').press('Escape');await page.locator('#document-categories [data-cat=all]').click();assert.equal(await page.locator('#documents-compact .compact-tile').count(),10);
    assert.equal(await page.locator('#home-faq .u-faq__item').count(),6);
   }
   if(!workspace){const faq=page.locator('#home-faq .u-faq__group'),summary=faq.locator(':scope > summary');await summary.focus();await page.keyboard.press('Enter');assert.equal(await faq.evaluate(x=>x.open),true);await page.keyboard.press('Enter');assert.equal(await faq.evaluate(x=>x.open),false);}
   if(isPrivate){await page.locator('#site-privacy-trigger').press('Enter');assert(await page.locator('dialog[open]').isVisible());await page.keyboard.press('Escape');assert.deepEqual(external,[]);}
   assert.deepEqual(errors,[]);pass('Chromium '+rel+' mobile/desktop light/dark, controls and privacy');
  }
 }
}finally{await ctx?.close();await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
console.log('D6.2 targeted checks: '+passed+' PASS');
