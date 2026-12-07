"""Chromium component-only layout/keyboard checks with real workspace JS/CSS and metadata doubles.
Not a production build; no PDF.js, CSP, SW, or real browser PDF processing is claimed.
Run from project root, with Python Playwright, Node TypeScript, PyMuPDF and Chromium installed.
"""
import json, os, subprocess, sys, re, base64
from pathlib import Path
import fitz
from playwright.sync_api import sync_playwright
root=Path.cwd();env=dict(os.environ)
if not env.get('NODE_PATH'):env['NODE_PATH']=subprocess.check_output(['npm','root','-g'],text=True).strip()
modules=json.loads(subprocess.check_output(['node','qa/d3-dom-bundle.cjs'],env=env,text=True))
css='\n'.join((root/f).read_text() for f in ['src/ui/tokens.css','src/ui/fonts.css','src/ui/styles.css','src/documents/basic.css'])
for f in (root/'public/fonts').glob('*.woff2'):
 css=re.sub(r'url\([^)]*'+re.escape(f.name)+r'[^)]*\)',f'url(data:font/woff2;base64,{base64.b64encode(f.read_bytes()).decode()})',css)
fixture=root/'qa/fixtures/d3/mixed.pdf';data=fixture.read_bytes()
with fitz.open(fixture) as d:
 meta={'pages':[{'rotation':p.rotation,'width':p.cropbox.width,'height':p.cropbox.height} for p in d]}
loader='''({modules,meta,lang,id,template})=>{
 const cache={};const normalize=(p)=>{const a=[];for(const x of p.split('/')){if(x==='..')a.pop();else if(x!=='.')a.push(x);}return a.join('/')};
 function load(k){if(cache[k])return cache[k].exports;if(!(k in modules))throw Error('QA module missing '+k);const m=cache[k]={exports:{}};new Function('require','exports','module','__meta',modules[k])((p)=>load(normalize(k.slice(0,k.lastIndexOf('/')+1)+p)),m.exports,m,{url:'https://test.invalid/'+k,env:{BASE_URL:'/',PROD:false}});return m.exports;}
 const read=load('src/documents/read-operations.ts');read.inspectReadablePdf=async()=>meta;read.executeReadPdf=async()=>{throw Error('No engine in DOM test');};
 // The test double exposes only geometry; preview engine and output are deliberately not mocked.
 const catalog=load('src/documents/catalog.ts');const html=catalog.renderDocumentHtml(template,lang,'/','https://tools.goldlexx.ru',id);const doc=new DOMParser().parseFromString(html,'text/html');document.documentElement.lang=lang;document.body.innerHTML=doc.body.innerHTML.replace(/<script[^>]*>.*?<\\/script>/gs,'');
 const api=load('src/documents/extended-workspace.ts');const dispatcher={busy:false,run:async(job)=>{if(job.operation!=='pdf-info')throw Error('No engine in DOM test');return {documents:[meta],artifacts:[],pageCount:meta.pages.length}},cancel(){},dispose(){}};
 window.qaWorkspace=api.mountExtendedWorkspace(document.querySelector('#document-workspace'),lang,id,dispatcher);
}'''
checks=[]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('D3_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);print('Chromium',browser.version)
 for lang in ['ru','en']:
  for id in ['pdf-organize','pdf-to-images','pdf-text']:
   page=browser.new_page(viewport={'width':320,'height':900});page.set_content('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style></head><body></body></html>');page.evaluate(loader,{'modules':modules,'meta':meta,'lang':lang,'id':id,'template':(root/'documents.html').read_text()})
   assert page.locator('[data-doc-run]').is_disabled();page.locator('[data-doc-input]').set_input_files({'name':'test.pdf','mimeType':'application/pdf','buffer':data});page.wait_for_function("document.querySelectorAll('[data-doc-pages] .doc-page').length === 3 && document.querySelector('[data-doc-cancel]').disabled")
   for width in [320,375,768,1440]:
    page.set_viewport_size({'width':width,'height':900})
    for theme in ['light','dark']:
     page.evaluate('(theme)=>document.documentElement.dataset.theme=theme',theme);page.evaluate('document.fonts.ready');page.wait_for_timeout(30)
     assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),(lang,id,width,theme,page.evaluate('document.documentElement.scrollWidth'));checks.append({'name':f'{lang} {id} {width} {theme} loaded layout','status':'PASS'})
   if id=='pdf-organize':
    page.locator('[data-doc-none]').click();page.locator('[data-control="drag"]').nth(2).press('ArrowUp');assert page.locator('[data-doc-pages] .doc-page').evaluate_all('(cards)=>cards.map(c=>Number(c.dataset.source))')==[1,3,2]
    page.locator('[data-doc-pages] input').nth(1).check();page.locator('[data-doc-duplicate]').click();assert page.locator('[data-doc-pages] .doc-page').count()==4;page.locator('[data-doc-turn="90"]').click();page.locator('[data-doc-remove]').click();assert page.locator('[data-doc-pages] .doc-page').count()==3;page.locator('[data-doc-all]').click();assert page.locator('[data-doc-remove]').is_disabled();page.locator('[data-doc-reset]').click();assert page.locator('[data-doc-pages] .doc-page').evaluate_all('(cards)=>cards.map(c=>Number(c.dataset.source))')==[1,2,3];checks.append({'name':lang+' organizer keyboard/reorder/duplicate/delete/reset','status':'PASS'})
    # Genuine Chromium mouse and CDP touch pointer events against production DOM code.
    source=page.locator('[data-control="drag"]').nth(1);target=page.locator('[data-doc-pages] .doc-page').first;source.scroll_into_view_if_needed();a=source.bounding_box();b=target.bounding_box()
    page.mouse.move(a['x']+a['width']/2,a['y']+a['height']/2);page.mouse.down();page.mouse.move(b['x']+b['width']/2,b['y']+b['height']/2,steps=8);page.mouse.up();assert page.locator('[data-doc-pages] .doc-page').evaluate_all('(cards)=>cards.map(c=>Number(c.dataset.source))')==[2,1,3];checks.append({'name':lang+' organizer mouse reorder','status':'PASS'})
    page.locator('[data-doc-reset]').click();source=page.locator('[data-control="drag"]').nth(1);target=page.locator('[data-doc-pages] .doc-page').first;source.scroll_into_view_if_needed();a=source.bounding_box();b=target.bounding_box();session=page.context.new_cdp_session(page)
    session.send('Emulation.setTouchEmulationEnabled',{'enabled':True,'maxTouchPoints':1});x0=round(a['x']+a['width']/2);y0=round(a['y']+a['height']/2);x1=round(b['x']+b['width']/2);y1=round(b['y']+b['height']/2)
    session.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x0,'y':y0}]})
    for i in range(1,9):session.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':round(x0+(x1-x0)*i/8),'y':round(y0+(y1-y0)*i/8)}]})
    session.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});session.send('Emulation.setTouchEmulationEnabled',{'enabled':False});session.detach();assert page.locator('[data-doc-pages] .doc-page').evaluate_all('(cards)=>cards.map(c=>Number(c.dataset.source))')==[2,1,3];checks.append({'name':lang+' organizer touch pointer reorder','status':'PASS'})
   if id=='pdf-to-images':
    assert page.locator('[data-doc-pages] .doc-page-size').first.inner_text()=='750 × 500 px';page.locator('[data-doc-dpi]').select_option('300');assert page.locator('[data-doc-pages] .doc-page-size').first.inner_text()=='1500 × 1000 px';page.locator('[data-doc-quality]').fill('');assert page.locator('[data-doc-run]').is_disabled();page.locator('[data-doc-format]').select_option('image/png');assert page.locator('[data-doc-run]').is_enabled();checks.append({'name':lang+' raster options/size/invalid quality','status':'PASS'})
   if id=='pdf-text':
    page.locator('[data-doc-none]').click();assert page.locator('[data-doc-run]').is_disabled();page.locator('[data-doc-pages] input').first.check();assert page.locator('[data-doc-run]').is_enabled();checks.append({'name':lang+' text selection','status':'PASS'})
   page.locator('[data-doc-clear]').click();page.wait_for_function("document.querySelector('[data-doc-clear]').disabled");assert page.locator('[data-doc-pages] .doc-page').count()==0;page.close()
 browser.close()
result={'scope':'Chromium about:blank component-only, geometry test double; no actual PDF.js or production build','checks':checks}
path=Path(os.environ.get('D3_DOM_RESULTS','qa-results/d3-dom.json'));path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(result,ensure_ascii=False,indent=2));print(f'{len(checks)} PASS')
